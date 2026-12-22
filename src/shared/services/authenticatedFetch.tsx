import { refreshTokenStorage, tokenStorage } from "./tokenStorage"
import { assertSecureTransport, getServerUrl, parseStrictUrl } from "./config"
import { log, metric, startTrace, trackBreadcrumb } from "./crashReporting"
import { ApiError, ServerUnreachableError } from "./apiError"

const DEFAULT_TIMEOUT_MS = 15000
const RETRY_BASE_MS = 300

// Sentry attributes are low-cardinality by design: an id per path segment
// would make every request its own series, so ids collapse to ":id". Split and
// muscle names are user content (an injured muscle is health data).
const NAMED_SEGMENT_PARENTS = new Set(["split", "muscle", "group"])

export const routeOf = (url: string): string =>
  url
    .replace(/^https?:\/\/[^/]+/i, "")
    .split("?")[0]
    .split("/")
    .map((segment, i, all) => {
      if (/^\d+$|^local_|^[0-9a-f-]{16,}$/i.test(segment)) return ":id"
      if (NAMED_SEGMENT_PARENTS.has(all[i - 1]) && !NAMED_SEGMENT_PARENTS.has(segment))
        return ":name"
      return segment
    })
    .join("/") || "/"

const linkCallerSignal = (
  callerSignal: AbortSignal | null | undefined,
  controller: AbortController,
): (() => void) => {
  const forward = (): void => controller.abort()
  if (callerSignal?.aborted) controller.abort()
  else callerSignal?.addEventListener("abort", forward)
  return () => callerSignal?.removeEventListener("abort", forward)
}

const fetchWithRetry = async (
  url: string,
  init: RequestInit,
  attempts: number,
  method: string,
  route: string,
  timeoutMs: number,
): Promise<Response> => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController()
    const callerSignal = init.signal
    const unlinkCallerSignal = linkCallerSignal(callerSignal, controller)
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await fetch(url, { ...init, signal: controller.signal })
    } catch (error) {
      if ((error as Error).name === "AbortError" && callerSignal?.aborted) {
        throw error
      }
      if ((error as Error).name === "AbortError") {
        log.warn("api.timeout", { method, route, timeoutMs })
        throw new ServerUnreachableError()
      }
      if (attempt === attempts - 1) {
        log.warn("api.transport_error", {
          method,
          route,
          reason: (error as Error).message,
        })
        throw new ServerUnreachableError()
      }
      log.warn("api.retry", { method, route })
      console.debug(`[API] Retrying after transport error: ${url}`)
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_BASE_MS + Math.random() * RETRY_BASE_MS),
      )
    } finally {
      clearTimeout(timeoutHandle)
      unlinkCallerSignal()
    }
  }
  throw new Error(`Request failed after ${attempts} attempts`)
}

export interface AuthenticatedFetchOptions extends RequestInit {
  /** Overrides the 15s default, since uploads need longer than an API call. */
  timeoutMs?: number
}

export type HttpFetch = (
  url: string,
  options?: AuthenticatedFetchOptions,
) => Promise<Response>

export type SessionRefreshResult = "refreshed" | "rejected" | "unreachable"

let sessionRefresher: (() => Promise<SessionRefreshResult>) | null = null

/** AuthContext runs the refresh (dedup, logout on rejection). This module only requests one. */
export const setSessionRefresher = (
  refresher: (() => Promise<SessionRefreshResult>) | null,
): void => {
  sessionRefresher = refresher
}

// Signing out while the refresh token is being rejected must not ask for yet
// another refresh: the rejection path is what triggered the sign-out.
const SIGNOUT_ROUTE = "/api/auth/signout"

/**
 * Fetch with the bearer token attached for the configured server only. GET and
 * HEAD retry once on a transport error. A 401 triggers one session refresh and
 * one replay, then throws `ApiError("SESSION_EXPIRED", 401)`.
 */
export const authenticatedFetch = (
  url: string,
  options: AuthenticatedFetchOptions = {},
): Promise<Response> => fetchAuthenticated(url, options, true)

/**
 * Whether the token may go to `url`: the configured server's origin only. Dev builds also accept
 * the server's host on another port, where the dev marketplace runs (5100 beside the server's 5000).
 */
export function isOwnServer(url: string): boolean {
  const target = parseStrictUrl(url)
  const server = parseStrictUrl(getServerUrl())
  if (!target || !server) return false
  const sameOrigin =
    target.scheme === server.scheme && target.host.toLowerCase() === server.host.toLowerCase()
  return sameOrigin || (__DEV__ && target.hostname === server.hostname)
}

const fetchAuthenticated = async (
  url: string,
  options: AuthenticatedFetchOptions,
  mayRefresh: boolean,
): Promise<Response> => {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...init } = options
  const resolvedUrl = /^https?:\/\//i.test(url)
    ? url
    : `${getServerUrl()}${url}`

  assertSecureTransport(resolvedUrl)

  console.debug(`[API] Calling: ${resolvedUrl}`)
  const toOwnServer = isOwnServer(resolvedUrl)
  const token = toOwnServer ? await tokenStorage.get() : null

  // A multipart body sets its own Content-Type boundary. Forcing JSON here
  // would make the server unable to parse it.
  const isMultipart = init.body instanceof FormData
  const headers: Record<string, string> = {
    ...(isMultipart ? {} : { "Content-Type": "application/json" }),
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(init.headers as Record<string, string>),
  }

  const method = (init.method ?? "GET").toUpperCase()
  const attempts = method === "GET" || method === "HEAD" ? 2 : 1
  const route = routeOf(resolvedUrl)
  const startedAt = Date.now()
  const stopTrace = startTrace("api.request")
  const response = await fetchWithRetry(
    resolvedUrl,
    { ...init, headers },
    attempts,
    method,
    route,
    timeoutMs,
  )

  stopTrace({ method, route, status: String(response.status), outcome: response.ok ? "ok" : "http_error" })
  recordResponse(response, method, route, Date.now() - startedAt)

  // Login, registration and refresh use raw fetch, so a 401 here can only mean
  // the bearer token itself was rejected, regardless of the message body.
  if (response.status === 401 && toOwnServer) {
    return retryAfterRefresh(url, options, { token, mayRefresh, method, route })
  }

  return response
}

const recordResponse = (
  response: Response,
  method: string,
  route: string,
  durationMs: number,
): void => {
  trackBreadcrumb("api", `${method} ${route}`, { status: response.status, durationMs })
}

const refreshOutcome = async (token: string | null): Promise<SessionRefreshResult> => {
  const current = await tokenStorage.get()
  // Another request may already have refreshed while this one was in flight.
  if (current && current !== token) return "refreshed"
  return sessionRefresher?.() ?? "rejected"
}

const retryAfterRefresh = async (
  url: string,
  options: AuthenticatedFetchOptions,
  { token, mayRefresh, method, route }: {
    token: string | null
    mayRefresh: boolean
    method: string
    route: string
  },
): Promise<Response> => {
  // An unreadable keystore may still hold one, so it counts as present.
  const hasRefreshToken = (await refreshTokenStorage.read()) !== null
  // Without a refresh token the refresher answers "rejected", which is what
  // logs the session out instead of failing every request.
  if (mayRefresh && (hasRefreshToken || token) && route !== SIGNOUT_ROUTE) {
    const outcome = await refreshOutcome(token)
    if (outcome === "refreshed") return fetchAuthenticated(url, options, false)
    if (outcome === "unreachable") throw new ServerUnreachableError()
  }
  console.warn("Token rejected, clearing access token")
  log.warn("auth.token_rejected", { method, route })
  metric.count("auth.session_expired")
  // Only dropped while a refresh token can restore the session.
  if (hasRefreshToken) await tokenStorage.clearAccess()
  // Must be an ApiError: isCredentialRejection() keys off it to tell a
  // rejected credential from an unreachable server.
  throw new ApiError("SESSION_EXPIRED", 401)
}
