import { create, act, type ReactTestRenderer } from "react-test-renderer"
import { AppState } from "react-native"
import { program } from "test-utils/fixtures"
import { resetMemorySqlite } from "test-utils/memorySqlite"

jest.mock("@shared/services/sqliteStorage", () => require("test-utils/memorySqlite"))

const mockUser = { current: { id: "u1", username: "tester" } }
jest.mock("../AuthContext", () => ({
  useAuthToken: () => "token",
  useAuth: () => ({ user: mockUser.current, logout: jest.fn(), consented: true }),
}))

jest.mock("../hooks/useRealtimeSocket", () => ({
  useRealtimeSocket: () => ({
    send: jest.fn(() => true),
    connected: true,
    subscribe: () => () => {},
    onReconnect: () => () => {},
    authError: false,
    connectionFailed: false,
  }),
}))

jest.mock("@shared/services/appMode", () => ({
  isServerless: jest.fn().mockResolvedValue(false),
  getAppMode: jest.fn().mockResolvedValue("online"),
  onAppModeChange: { subscribe: () => () => {} },
}))

jest.mock("../hooks/useServerSync", () => ({
  useServerSync: () => ({ fetchSessionHistory: jest.fn(), syncFromServer: jest.fn(async () => ({})) }),
}))

jest.mock("@features/workout/services", () => ({
  workoutApi: {
    startSession: jest.fn(),
    recordSet: jest.fn(),
    endSession: jest.fn(),
    deleteSet: jest.fn(),
    updateSessionDay: jest.fn(),
    getAnalytics: jest.fn(async () => null),
    getSessionHistory: jest.fn(async () => []),
  },
}))
jest.mock("@features/plan/services", () => ({
  programApi: { fetchSavedProgram: jest.fn(async () => null), setCurrentDay: jest.fn(async () => undefined) },
}))

import { WorkoutProvider, useWorkout, useWorkoutSyncStatus } from "../WorkoutContext"
import { saveToStorage, STORAGE_KEYS } from "@shared/services/storage"
import { weekStart } from "@utils/dayCompletion"
import { toDateString } from "@utils/format"

const mockWorkoutApi = jest.requireMock("@features/workout/services").workoutApi as Record<string, jest.Mock>

const ctx: { current?: ReturnType<typeof useWorkout> } = {}
const queue: { current?: ReturnType<typeof useWorkoutSyncStatus> } = {}
function Probe() {
  ctx.current = useWorkout()
  queue.current = useWorkoutSyncStatus()
  return null
}
const tree = () => (
  <WorkoutProvider>
    <Probe />
  </WorkoutProvider>
)

let root: ReactTestRenderer | undefined
const listeners: ((state: string) => void)[] = []

for (const m of ["error", "warn", "info", "debug", "log"] as const) console[m] = jest.fn()

afterEach(async () => {
  await act(async () => {
    root?.unmount()
    await new Promise((r) => setTimeout(r, 0))
  })
  jest.restoreAllMocks()
})

it("resets the week when the app comes back to the foreground in a new week", async () => {
  resetMemorySqlite()
  listeners.length = 0
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
    listeners.push(fn as (state: string) => void)
    return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>
  })
  await saveToStorage(STORAGE_KEYS.WORKOUT_DATA, program, "u1")
  await saveToStorage(STORAGE_KEYS.SELECTED_SPLIT, "A", "u1")
  await saveToStorage(STORAGE_KEYS.COMPLETED_DAYS, { 1: { 0: { 0: { weight: 80, reps: 8 } } } }, "u1")
  await saveToStorage(STORAGE_KEYS.LAST_RESET_DATE, toDateString(weekStart()), "u1")
  await act(async () => {
    root = create(tree())
  })
  expect(Object.keys(ctx.current!.completedDays)).toEqual(["1"])

  // The marker now predates this week's Monday, as it does once Sunday night has passed.
  await saveToStorage(STORAGE_KEYS.LAST_RESET_DATE, "2000-01-03", "u1")
  await act(async () => {
    for (const fn of listeners) fn("active")
    await new Promise((r) => setTimeout(r, 0))
  })

  expect(ctx.current!.completedDays).toEqual({})
})
