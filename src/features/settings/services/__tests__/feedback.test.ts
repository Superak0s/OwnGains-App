jest.mock("@shared/services/appMode", () => ({ getAppMode: jest.fn(async () => "online") }))
jest.mock("@shared/services/tokenStorage", () => ({
  tokenStorage: { get: jest.fn(async () => "tok") },
  refreshTokenStorage: { get: jest.fn(async () => "refresh") },
}))
jest.mock("@shared/services/config", () => ({
  ...jest.requireActual("@shared/services/config"),
  getServerUrl: jest.fn(),
}))

import { getAppMode } from "@shared/services/appMode"
import { getServerUrl } from "@shared/services/config"
import { FEEDBACK_URL, sendFeedback } from "../feedback"

const serverOf = (url: string) => url.replace(/\/api\/feedback$/, "")

let headers: Record<string, string> | undefined
let body: Record<string, unknown> | undefined

function mockFetch(status = 201, response: unknown = { success: true }) {
  global.fetch = jest.fn(async (_url: string, init?: RequestInit) => {
    headers = init?.headers as Record<string, string>
    body = JSON.parse(String(init?.body))
    return new Response(JSON.stringify(response), { status })
  }) as unknown as typeof fetch
}

describe("sendFeedback", () => {
  beforeEach(() => {
    jest.mocked(getAppMode).mockResolvedValue("online")
    jest.mocked(getServerUrl).mockReturnValue(serverOf(FEEDBACK_URL))
  })

  it("attaches the token when the user is signed in to the feedback server", async () => {
    mockFetch()
    await sendFeedback({ kind: "bug", message: " Broken ", contact: "" })
    expect(headers?.Authorization).toBe("Bearer tok")
    expect(body).toMatchObject({ kind: "bug", message: "Broken" })
    expect(body?.contact).toBeUndefined()
  })

  it("never sends a token issued by another server", async () => {
    jest.mocked(getServerUrl).mockReturnValue("https://selfhosted.example")
    mockFetch()
    await sendFeedback({ kind: "idea", message: "Hi" })
    expect(headers?.Authorization).toBeUndefined()
  })

  it("sends anonymously in offline mode", async () => {
    jest.mocked(getAppMode).mockResolvedValue("offline")
    mockFetch()
    await sendFeedback({ kind: "other", message: "Hi" })
    expect(headers?.Authorization).toBeUndefined()
  })

  it("throws the server's error message", async () => {
    jest.mocked(getAppMode).mockResolvedValue("offline")
    mockFetch(429, { success: false, error: "Too much feedback" })
    await expect(sendFeedback({ kind: "bug", message: "Hi" })).rejects.toMatchObject({
      message: "Too much feedback",
      status: 429,
    })
  })
})
