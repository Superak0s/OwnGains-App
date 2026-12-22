jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}))

jest.mock("@shared/services/config", () => ({
  getServerUrl: jest.fn(() => "https://api.example.com"),
  assertSecureTransport: jest.fn(),
}))

jest.mock("@shared/services/sqliteStorage", () => ({
  setStorageItem: jest.fn().mockResolvedValue(undefined),
  getStorageItem: jest.fn().mockResolvedValue(null),
  getStorageItemSync: jest.fn(() => null),
  removeStorageItem: jest.fn().mockResolvedValue(undefined),
  setStorageErrorHandler: jest.fn(),
}))

type Modules = {
  SecureStore: { getItemAsync: jest.Mock; setItemAsync: jest.Mock; deleteItemAsync: jest.Mock }
  authService: typeof import("../services/on/auth").authService
  tokens: typeof import("@shared/services/tokenStorage")
  ServerUnreachableError: typeof import("@shared/services/apiError").ServerUnreachableError
}

// Fresh modules per test, because the token cache is module state.
const load = (): Modules => {
  jest.resetModules()
  const SecureStore = require("expo-secure-store")
  SecureStore.getItemAsync.mockResolvedValue(null)
  SecureStore.setItemAsync.mockResolvedValue(undefined)
  SecureStore.deleteItemAsync.mockResolvedValue(undefined)
  return {
    SecureStore,
    authService: require("../services/on/auth").authService,
    tokens: require("@shared/services/tokenStorage"),
    ServerUnreachableError: require("@shared/services/apiError").ServerUnreachableError,
  }
}

it("does not write tokens back when they were cleared while the refresh was in flight", async () => {
  const { SecureStore, authService, tokens, ServerUnreachableError } = load()
  SecureStore.getItemAsync.mockImplementation(async (key: string) =>
    key === "auth_refresh_token" ? "old-refresh" : "old-access",
  )
  let resolveFetch: (value: unknown) => void = () => {}
  globalThis.fetch = jest.fn(() => new Promise((resolve) => (resolveFetch = resolve))) as jest.Mock

  const refreshing = authService.refreshToken()
  await new Promise((r) => setTimeout(r, 0))
  expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  await tokens.tokenStorage.clear()
  resolveFetch({
    ok: true,
    status: 200,
    json: async () => ({ token: "new-access", refreshToken: "new-refresh" }),
  })

  await expect(refreshing).rejects.toBeInstanceOf(ServerUnreachableError)
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled()
  expect(await tokens.refreshTokenStorage.get()).toBeNull()
  expect(await tokens.tokenStorage.get()).toBeNull()
})

it("treats an unreadable keystore as transient, not as a missing refresh token", async () => {
  const { SecureStore, authService, ServerUnreachableError } = load()
  SecureStore.getItemAsync.mockRejectedValue(new Error("keystore locked"))
  globalThis.fetch = jest.fn()

  await expect(authService.refreshToken()).rejects.toBeInstanceOf(ServerUnreachableError)
  expect(globalThis.fetch).not.toHaveBeenCalled()
})

it("still answers no session when the keystore reads fine and holds no refresh token", async () => {
  const { authService } = load()
  globalThis.fetch = jest.fn()

  await expect(authService.refreshToken()).resolves.toBeNull()
})
