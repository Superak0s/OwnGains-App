import React from "react"
import { fireEvent, screen, waitFor } from "@testing-library/react-native"
import SettingsScreen, { syncResultMessage } from "@features/settings/SettingsScreen"
import { renderWithProviders, current } from "test-utils/renderWithProviders"
import { user, emptyAccount, program, noPlanSelected } from "test-utils/fixtures"
import { workoutApi } from "@features/workout/services/index"
import { authService } from "@features/auth/services/index"
import { isServerless, setAppMode } from "@shared/services/appMode"
import { restoreDeviceBackup } from "@utils/deviceBackup"
import * as DocumentPicker from "expo-document-picker"
import { ApiError, ServerUnreachableError } from "@shared/services/apiError"
import { scheduleTestAlarm } from "@shared/services/supplementReminders"
import { loadFromStorage, STORAGE_KEYS } from "@shared/services/storage"
import * as crashReporting from "@shared/services/crashReporting"
import { friendsApi } from "@features/friends/services"
import { canAuthenticate, forgetMe } from "@features/skins/services/marketplace"
import { getGoogleIdToken, GoogleSignInCancelledError } from "@features/auth/googleSignIn"

jest.mock("@shared/services/sqliteStorage", () => require("test-utils/memorySqlite"))
jest.mock("@shared/context/AuthContext", () => require("test-utils/renderWithProviders").authModule)
jest.mock("@shared/context/WorkoutContext", () => require("test-utils/renderWithProviders").workoutModule)
jest.mock("@shared/context/ThemeContext", () => require("test-utils/renderWithProviders").themeModule)
jest.mock("@shared/context/JointSessionContext", () => require("test-utils/renderWithProviders").jointSessionModule)
jest.mock("@react-navigation/native", () => require("test-utils/renderWithProviders").navigationModule)

jest.mock("@features/tutorial/TutorialMenuSheet", () => () => null)
jest.mock("@features/tutorial/TutorialContext", () => ({ useTutorial: () => ({ offerTrainerTour: jest.fn() }) }))

jest.mock("@shared/services/appMode", () => ({
  isServerless: jest.fn(async () => false),
  setAppMode: jest.fn(async () => {}),
  restartOnboarding: jest.fn(async () => {}),
  onAppModeChange: { subscribe: jest.fn(() => () => {}) },
}))
jest.mock("@features/workout/services/index", () => ({
  workoutApi: {
    deleteAllUserData: jest.fn(async () => ({ success: true })),
    getSessionHistoryPage: jest.fn(async () => ({ sessions: [], nextCursor: null })),
    getSessionHistory: jest.fn(async () => []),
    getAllSessions: jest.fn(async () => []),
  },
}))
jest.mock("@features/plan/services/index", () => ({ programApi: {} }))
jest.mock("@features/friends/services", () => ({
  friendsApi: { getBlockedUsers: jest.fn(async () => []), unblockUser: jest.fn(async () => {}) },
}))
jest.mock("@features/auth/services/index", () => ({
  authService: {
    deleteAccount: jest.fn(async () => {}),
    verifyIdentity: jest.fn(async () => {}),
    recordConsent: jest.fn(async () => {}),
    exportAccountData: jest.fn(async () => ({})),
    changePassword: jest.fn(async () => {}),
  },
}))
jest.mock("@shared/services/serverVersion", () => ({
  ...jest.requireActual("@shared/services/serverVersion"),
  checkServerVersion: jest.fn(async () => null),
}))
jest.mock("@utils/deviceBackup", () => ({
  ...jest.requireActual("@utils/deviceBackup"),
  restoreDeviceBackup: jest.fn(async () => ({ photosOmitted: 0 })),
}))
jest.mock("@shared/services/supplementReminders", () => ({
  ...jest.requireActual("@shared/services/supplementReminders"),
  scheduleTestAlarm: jest.fn(async () => true),
}))
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }))
jest.mock("@features/auth/googleSignIn", () => ({
  ...jest.requireActual("@features/auth/googleSignIn"),
  getGoogleIdToken: jest.fn(async () => "google-id-token"),
}))
jest.mock("@features/skins/services/marketplace", () => ({
  canAuthenticate: jest.fn(async () => false),
  forgetMe: jest.fn(async () => null),
}))
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation(() => ({ text: async () => mockFileText })),
}))

let mockFileText = ""

const deleteAllUserData = workoutApi.deleteAllUserData as jest.Mock
const deleteAccount = authService.deleteAccount as jest.Mock
const verifyIdentity = authService.verifyIdentity as jest.Mock
const recordConsent = authService.recordConsent as jest.Mock
const restore = restoreDeviceBackup as jest.Mock
const pickDocument = DocumentPicker.getDocumentAsync as jest.Mock

const press = (label: string) => fireEvent.press(screen.getByLabelText(label))
const pressText = (text: string) => fireEvent.press(screen.getByText(text))
const openPrivacy = () => press("Privacy and Data")

const mount = (options: Parameters<typeof renderWithProviders>[1] = {}) =>
  renderWithProviders(<SettingsScreen />, {
    auth: { user },
    workout: { workoutData: program, selectedSplit: "ppl" },
    ...options,
  })

beforeEach(() => {
  jest.clearAllMocks()
  ;(isServerless as jest.Mock).mockResolvedValue(false)
  globalThis.fetch = jest.fn(async () => {
    throw new Error("no network in tests")
  }) as jest.Mock
  jest.spyOn(console, "error").mockImplementation(() => {})
  jest.spyOn(console, "warn").mockImplementation(() => {})
})

describe("SettingsScreen mounts with unusual data", () => {
  it.each([
    ["an empty account", { workout: emptyAccount }],
    ["no plan selected", { workout: noPlanSelected }],
    ["no signed-in user", { auth: { user: null } }],
  ])("does not crash on open with %s", async (_name, options) => {
    await mount(options as Parameters<typeof renderWithProviders>[1])
    await openPrivacy()
    expect(await screen.findByLabelText("Clear all data")).toBeTruthy()
  })
})

describe("Clear All Data", () => {
  it("deletes nothing when the confirmation is cancelled", async () => {
    await mount()
    await openPrivacy()
    await press("Clear all data")
    await press("Cancel")
    expect(deleteAllUserData).not.toHaveBeenCalled()
    expect(current.workout.clearAllData).not.toHaveBeenCalled()
  })

  it("keeps local data and shows the server's reason when the password is wrong", async () => {
    deleteAllUserData.mockRejectedValueOnce(new ApiError("Incorrect password", 401))
    await mount()
    await openPrivacy()
    await press("Clear all data")
    await press("Clear")
    await fireEvent.changeText(screen.getByLabelText("Current password to confirm clearing all data"), "nope")
    await pressText("Clear everything")

    expect(await screen.findByText("Incorrect password")).toBeTruthy()
    expect(deleteAllUserData).toHaveBeenCalledWith("nope", undefined)
    expect(current.workout.clearAllData).not.toHaveBeenCalled()
  })

  it("keeps local data when the server answers success: false", async () => {
    deleteAllUserData.mockResolvedValueOnce({ success: false, error: "Server refused" })
    await mount()
    await openPrivacy()
    await press("Clear all data")
    await press("Clear")
    await fireEvent.changeText(screen.getByLabelText("Current password to confirm clearing all data"), "pw")
    await pressText("Clear everything")

    expect(await screen.findByText("Your data could not be cleared. Try again.")).toBeTruthy()
    expect(current.workout.clearAllData).not.toHaveBeenCalled()
  })

  it("clears offline data without asking for a password", async () => {
    ;(isServerless as jest.Mock).mockResolvedValue(true)
    await mount()
    await openPrivacy()
    await waitFor(() => expect(screen.queryByLabelText("Withdraw health data consent")).toBeNull())
    await press("Clear all data")
    await press("Clear")

    await waitFor(() => expect(current.workout.clearAllData).toHaveBeenCalled())
    expect(deleteAllUserData).toHaveBeenCalledWith("", undefined)
  })

  it("clears a Google-only account's data with a Google re-auth instead of a password", async () => {
    await mount({ auth: { user: { ...user, hasPassword: false } } })
    await openPrivacy()
    await press("Clear all data")
    await press("Clear")

    await waitFor(() => expect(deleteAllUserData).toHaveBeenCalledWith(null, "google-id-token"))
    await waitFor(() => expect(current.workout.clearAllData).toHaveBeenCalled())
  })
})

describe("Delete Account", () => {
  const openAndSubmit = async (password: string) => {
    await fireEvent.press(screen.getByLabelText(/Open account settings/))
    await press("Delete my account permanently")
    await fireEvent.changeText(screen.getByLabelText("Current password to confirm account deletion"), password)
    await pressText("Delete forever")
  }

  it("deletes nothing when the sheet is cancelled", async () => {
    await mount()
    await fireEvent.press(screen.getByLabelText(/Open account settings/))
    await press("Delete my account permanently")
    const cancels = screen.getAllByLabelText("Cancel")
    await fireEvent.press(cancels[cancels.length - 1])
    expect(deleteAccount).not.toHaveBeenCalled()
    expect(current.auth.logout).not.toHaveBeenCalled()
  })

  it("anonymizes marketplace skins before deleting the account", async () => {
    ;(canAuthenticate as jest.Mock).mockResolvedValueOnce(true)
    const order: string[] = []
    ;(forgetMe as jest.Mock).mockImplementationOnce(async () => order.push("forgetMe"))
    deleteAccount.mockImplementationOnce(async () => order.push("deleteAccount"))
    await mount()
    await openAndSubmit("pw")
    await waitFor(() => expect(order).toEqual(["forgetMe", "deleteAccount"]))
    expect(verifyIdentity).toHaveBeenCalledWith("pw", undefined)
  })

  it("keeps marketplace skins attributed when the password is wrong", async () => {
    ;(canAuthenticate as jest.Mock).mockResolvedValueOnce(true)
    verifyIdentity.mockRejectedValueOnce(new ApiError("Incorrect password", 403))
    await mount()
    await openAndSubmit("wrong")

    expect(await screen.findByText("Incorrect password")).toBeTruthy()
    expect(forgetMe).not.toHaveBeenCalled()
    expect(deleteAccount).not.toHaveBeenCalled()
  })

  it("keeps marketplace skins attributed when the Google re-auth is cancelled", async () => {
    ;(canAuthenticate as jest.Mock).mockResolvedValueOnce(true)
    ;(getGoogleIdToken as jest.Mock).mockRejectedValueOnce(new GoogleSignInCancelledError())
    await mount({ auth: { user: { ...user, hasPassword: false } } })
    await fireEvent.press(screen.getByLabelText(/Open account settings/))
    await press("Delete my account permanently")
    await pressText("Delete forever")
    await waitFor(() => expect(getGoogleIdToken).toHaveBeenCalled())
    expect(forgetMe).not.toHaveBeenCalled()
    expect(deleteAccount).not.toHaveBeenCalled()
    ;(canAuthenticate as jest.Mock).mockReset().mockResolvedValue(false)
  })

  it("deletes a Google-only account with the proof taken before the marketplace step", async () => {
    ;(canAuthenticate as jest.Mock).mockResolvedValueOnce(true)
    await mount({ auth: { user: { ...user, hasPassword: false } } })
    await fireEvent.press(screen.getByLabelText(/Open account settings/))
    await press("Delete my account permanently")
    await pressText("Delete forever")
    await waitFor(() => expect(deleteAccount).toHaveBeenCalledWith(null, "google-id-token"))
    expect(forgetMe).toHaveBeenCalled()
  })

  it("skips the marketplace without an account there", async () => {
    await mount()
    await openAndSubmit("pw")
    await waitFor(() => expect(deleteAccount).toHaveBeenCalled())
    expect(forgetMe).not.toHaveBeenCalled()
  })

  it("still deletes the account when the marketplace fails", async () => {
    ;(canAuthenticate as jest.Mock).mockResolvedValueOnce(true)
    ;(forgetMe as jest.Mock).mockRejectedValueOnce(new Error("down"))
    await mount()
    await openAndSubmit("pw")
    await waitFor(() => expect(deleteAccount).toHaveBeenCalledWith("pw", undefined))
  })

  it("keeps the session and local data when the server is unreachable", async () => {
    deleteAccount.mockRejectedValueOnce(new ServerUnreachableError())
    await mount()
    await openAndSubmit("pw")

    expect(await screen.findByText(new ServerUnreachableError().message)).toBeTruthy()
    expect(current.workout.clearAllData).not.toHaveBeenCalled()
    expect(current.auth.logout).not.toHaveBeenCalled()
  })

  it("keeps everything when the server rejects the password", async () => {
    deleteAccount.mockRejectedValueOnce(new ApiError("Incorrect password", 401))
    await mount()
    await openAndSubmit("wrong")

    expect(await screen.findByText("Incorrect password")).toBeTruthy()
    expect(deleteAccount).toHaveBeenCalledWith("wrong", undefined)
    expect(current.workout.clearAllData).not.toHaveBeenCalled()
  })

  it("does not delete an offline profile until DELETE is typed", async () => {
    ;(isServerless as jest.Mock).mockResolvedValue(true)
    await mount()
    await screen.findByLabelText(/Open account settings/)
    await fireEvent.press(screen.getByLabelText(/Open account settings/))
    await press("Delete my account permanently")
    await pressText("Delete forever")
    expect(deleteAccount).not.toHaveBeenCalled()
  })
})

describe("Restore Data", () => {
  const backup = { format: "owngains-backup", version: 1, exportedAt: "2026-10-01T10:00:00.000Z", kv: {} }
  const pickFile = (name: string, text: string) => {
    mockFileText = text
    pickDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: `file:///${name}`, name }] })
  }

  it("restores nothing when the file picker is cancelled", async () => {
    pickDocument.mockResolvedValueOnce({ canceled: true, assets: null })
    await mount()
    await openPrivacy()
    await press("Restore a backup or import a Strength Level CSV")
    expect(restore).not.toHaveBeenCalled()
  })

  it("restores nothing when the merge/replace prompt is cancelled", async () => {
    pickFile("backup.json", JSON.stringify(backup))
    await mount()
    await openPrivacy()
    await press("Restore a backup or import a Strength Level CSV")
    await screen.findByText("Restore backup")
    await press("Cancel")
    expect(restore).not.toHaveBeenCalled()
  })

  it("refuses a truncated backup instead of importing it as CSV", async () => {
    pickFile("backup.json", '{"format":"owngains-backup","kv":{')
    await mount()
    await openPrivacy()
    await press("Restore a backup or import a Strength Level CSV")
    expect(await screen.findByText("Damaged backup")).toBeTruthy()
    expect(restore).not.toHaveBeenCalled()
  })

  it("shows the error and does not restart setup when a replace fails", async () => {
    restore.mockRejectedValueOnce(new Error("disk full"))
    pickFile("backup.json", JSON.stringify(backup))
    await mount()
    await openPrivacy()
    await press("Restore a backup or import a Strength Level CSV")
    await screen.findByText("Restore backup")
    await press("Replace")

    expect(await screen.findByText("Restore failed")).toBeTruthy()
    expect(restore).toHaveBeenCalledWith(expect.objectContaining({ format: "owngains-backup" }), "replace", "u1")
    expect(screen.queryByText("Backup restored")).toBeNull()
  })
})

describe("Withdraw Health Consent", () => {
  it("does nothing when the confirmation is cancelled", async () => {
    await mount()
    await openPrivacy()
    await press("Withdraw health data consent")
    await press("Cancel")
    expect(recordConsent).not.toHaveBeenCalled()
    expect(setAppMode).not.toHaveBeenCalled()
  })

  it("stays online and tells the user nothing was deleted when the server refuses", async () => {
    recordConsent.mockRejectedValueOnce(new ApiError("Not found", 404))
    await mount()
    await openPrivacy()
    await press("Withdraw health data consent")
    await press("Withdraw")

    expect(await screen.findByText(/Nothing was deleted/)).toBeTruthy()
    expect(recordConsent).toHaveBeenCalledWith(expect.any(String), false)
    expect(setAppMode).not.toHaveBeenCalled()
  })
})

describe("Test Alarm", () => {
  it("schedules one alarm when tapped twice while the first is still scheduling", async () => {
    let finish!: (ok: boolean) => void
    ;(scheduleTestAlarm as jest.Mock).mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (finish = resolve)),
    )
    await mount()
    await press("Developer")
    await press("Schedule a test supplement alarm")
    await press("Schedule a test supplement alarm")
    finish(true)
    expect(await screen.findByText(/The alarm rings in/)).toBeTruthy()
    expect(scheduleTestAlarm).toHaveBeenCalledTimes(1)
  })
})

describe("Blocked Users", () => {
  it("unblocks only after the confirmation", async () => {
    ;(friendsApi.getBlockedUsers as jest.Mock).mockResolvedValueOnce([{ id: 7, username: "bob" }])
    await mount()
    await openPrivacy()
    await press("Manage blocked users")
    await screen.findByLabelText("Unblock bob")
    await press("Unblock bob")
    expect(friendsApi.unblockUser).not.toHaveBeenCalled()
    expect(await screen.findByText("Unblock bob?")).toBeTruthy()
    const buttons = screen.getAllByText("Unblock")
    await fireEvent.press(buttons[buttons.length - 1])
    await waitFor(() => expect(friendsApi.unblockUser).toHaveBeenCalledWith(7))
  })
})

describe("Consent switches", () => {
  it("puts the switch back and says so when saving fails", async () => {
    const spy = jest.spyOn(crashReporting, "setCrashReportingEnabled").mockRejectedValueOnce(new Error("disk full"))
    await mount()
    await openPrivacy()
    const toggle = screen.getByLabelText("Send crash reports")
    const before = toggle.props.value as boolean
    await fireEvent(toggle, "valueChange", !before)
    expect(await screen.findByText("Couldn't Save Setting")).toBeTruthy()
    expect(screen.getByLabelText("Send crash reports").props.value).toBe(before)
    spy.mockRestore()
  })
})

describe("Dark muscle outlines", () => {
  const toggle = () => screen.getByLabelText("Use dark muscle outlines")

  it("starts off and is saved for the account", async () => {
    const { unmount } = await mount()
    await press("Appearance")
    expect(toggle().props.value).toBe(false)
    await fireEvent(toggle(), "valueChange", true)
    expect(toggle().props.value).toBe(true)
    await waitFor(async () =>
      expect(await loadFromStorage(STORAGE_KEYS.DARK_MUSCLE_OUTLINES, user.id)).toBe(true),
    )
    await unmount()
    await mount()
    await press("Appearance")
    await waitFor(() => expect(toggle().props.value).toBe(true))
  })
})

describe("Navigation", () => {
  it("opens a sub-page from the index and returns to it", async () => {
    await mount()
    expect(screen.queryByLabelText("Use manual time between sets")).toBeNull()
    await press("Workout")
    expect(screen.getByLabelText("Use manual time between sets")).toBeTruthy()
    await press("Back to settings")
    expect(screen.queryByLabelText("Use manual time between sets")).toBeNull()
    expect(screen.getByLabelText("Privacy and Data")).toBeTruthy()
  })
})

describe("syncResultMessage", () => {
  it("reports what synced and what is still waiting", () => {
    expect(syncResultMessage(3, 0)).toBe("All changes synced")
    expect(syncResultMessage(3, 1)).toBe("Synced 2 of 3. 1 change still waiting.")
    expect(syncResultMessage(2, 2)).toBe("Synced 0 of 2. 2 changes still waiting.")
  })
})
