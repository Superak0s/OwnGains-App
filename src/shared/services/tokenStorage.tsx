import * as SecureStore from "expo-secure-store"
import { log, metric } from "./crashReporting"
import { ServerUnreachableError } from "./apiErrorClasses"

const SECURE_TOKEN_KEY = "auth_token"
const SECURE_REFRESH_TOKEN_KEY = "auth_refresh_token"

// SecureStore throws when the keystore is unavailable (locked device, a
// keystore corrupted by a device restore). A token that cannot be read is the
// same as no token, and a token that cannot be written must not be reported to
// the caller as a failed sign-in, because the server has already created the session.
/** Resolves undefined when the store could not be read, so the caller can retry later. */
const readSecure = async (key: string): Promise<string | null | undefined> => {
  try {
    return await SecureStore.getItemAsync(key)
  } catch (error) {
    console.warn(`Secure store unavailable while reading ${key}:`, error)
    metric.count("securestore.read_failed", 1, { attributes: { key } })
    log.warn("securestore.read_failed", { key })
    return undefined
  }
}

const writeSecure = async (key: string, value: string): Promise<boolean> => {
  try {
    await SecureStore.setItemAsync(key, value)
    return true
  } catch (error) {
    console.warn(`Secure store unavailable while writing ${key}:`, error)
    metric.count("securestore.write_failed", 1, { attributes: { key } })
    log.warn("securestore.write_failed", { key })
    return false
  }
}

const deleteSecure = async (key: string): Promise<void> => {
  try {
    await SecureStore.deleteItemAsync(key)
  } catch (error) {
    console.warn(`Secure store unavailable while clearing ${key}:`, error)
    metric.count("securestore.delete_failed", 1, { attributes: { key } })
    log.warn("securestore.delete_failed", { key })
  }
}

// SecureStore reads are native round-trips and every request attaches the
// token, so each read is cached until a set or clear changes it. A read that
// resolves after a set or clear lost the race and must not overwrite it.
const cachedSecureKey = (key: string) => {
  let cached: string | null | undefined
  let version = 0
  /** Resolves undefined when the store could not be read, which is not the same as no token. */
  const read = async (): Promise<string | null | undefined> => {
    if (cached !== undefined) return cached
    const startedAt = version
    const value = await readSecure(key)
    if (version !== startedAt) return cached ?? null
    if (value !== undefined) cached = value
    return value
  }
  return {
    read,
    get: async (): Promise<string | null> => (await read()) ?? null,
    /** Changes on every set or clear, so a caller can tell the key was replaced while it waited. */
    generation: (): number => version,
    set: (token: string): Promise<boolean> => {
      version++
      cached = token
      return writeSecure(key, token)
    },
    clear: (): Promise<void> => {
      version++
      cached = null
      return deleteSecure(key)
    },
  }
}

const accessToken = cachedSecureKey(SECURE_TOKEN_KEY)
const refreshToken = cachedSecureKey(SECURE_REFRESH_TOKEN_KEY)

export const tokenStorage = {
  get: accessToken.get,
  /** Resolves false when the token could not be persisted. The in-memory session still works for this run. */
  set: accessToken.set,
  /** Access token only. A rejected access token says nothing about the refresh token. */
  clearAccess: accessToken.clear,
  clear: async (): Promise<void> => {
    await Promise.all([accessToken.clear(), refreshToken.clear()])
  },
}

/**
 * Kept in a separate key so it is never reachable from the code paths that
 * attach the access token to a request: it goes to /api/auth/refresh and
 * nowhere else.
 */
export const refreshTokenStorage = refreshToken

let renewal: Promise<unknown> | null = null
let renewalsHeld = false

/**
 * Runs one token refresh at a time and shares it with concurrent callers.
 * Refresh tokens rotate, so presenting one twice reads as theft to the server
 * and revokes the whole session.
 */
export function singleRenewal<T>(run: () => Promise<T>): Promise<T> {
  if (renewalsHeld) return Promise.reject(new ServerUnreachableError())
  renewal ??= run().finally(() => {
    renewal = null
  })
  return renewal as Promise<T>
}

/**
 * Waits for a refresh in flight and refuses new ones until release is called.
 * A JS reload mid-refresh loses the rotated token the server already issued.
 * @returns release
 */
export async function holdRenewals(): Promise<() => void> {
  renewalsHeld = true
  await renewal?.catch(() => {})
  return () => {
    renewalsHeld = false
  }
}
