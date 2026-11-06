import { Platform } from "react-native"
import Constants from "expo-constants"
import { ApiError } from "@shared/services/apiError"
import { getAppMode } from "@shared/services/appMode"
import { authenticatedFetch, isOwnServer } from "@shared/services/authenticatedFetch"
import { OFFICIAL_SERVER_HOST } from "@shared/services/config"
import { countCall } from "@shared/services/dispatchProxy"
import { tokenStorage } from "@shared/services/tokenStorage"

/** Feedback always goes to the developer's server, whatever server the user syncs with. */
export const FEEDBACK_URL = `${__DEV__ ? "http://192.168.10.243:5000" : `https://${OFFICIAL_SERVER_HOST}`}/api/feedback`

export type FeedbackKind = "bug" | "idea" | "other"

export interface FeedbackInput {
  kind: FeedbackKind
  message: string
  contact?: string
}

// A token only goes along when it was issued by the server receiving the feedback.
async function mayAuthenticate(): Promise<boolean> {
  return (await getAppMode()) === "online" && !!(await tokenStorage.get()) && isOwnServer(FEEDBACK_URL)
}

export function sendFeedback(input: FeedbackInput): Promise<void> {
  return countCall("feedback", "send", "online", async () => {
    const res = await ((await mayAuthenticate()) ? authenticatedFetch : fetch)(FEEDBACK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: input.kind,
        message: input.message.trim(),
        contact: input.contact?.trim() || undefined,
        appVersion: Constants.expoConfig?.version,
        platform: Platform.OS,
        osVersion: String(Platform.Version),
      }),
    })
    if (res.ok) return
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new ApiError(data?.error ?? `The server answered ${res.status}`, res.status, data)
  })
}
