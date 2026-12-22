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

for (const m of ["error", "warn", "info", "debug", "log"] as const) console[m] = jest.fn()

beforeEach(async () => {
  resetMemorySqlite()
  jest.clearAllMocks()
  mockUser.current = { id: "u1", username: "tester" }
  jest.spyOn(AppState, "addEventListener").mockImplementation(
    () => ({ remove: () => {} }) as ReturnType<typeof AppState.addEventListener>,
  )
  await saveToStorage(STORAGE_KEYS.WORKOUT_DATA, program, "u1")
  await saveToStorage(STORAGE_KEYS.SELECTED_SPLIT, "A", "u1")
  await saveToStorage(STORAGE_KEYS.CURRENT_DAY, "1", "u1")
  await act(async () => {
    root = create(tree())
  })
})

afterEach(async () => {
  await act(async () => {
    root?.unmount()
    await new Promise((r) => setTimeout(r, 0))
  })
  jest.restoreAllMocks()
})

it("does not carry one account's live session and sync queue over to the next account seated", async () => {
  mockWorkoutApi.startSession.mockResolvedValue(123)
  mockWorkoutApi.recordSet.mockRejectedValue(new TypeError("Network request failed"))
  await act(async () => {
    await ctx.current!.saveSetDetails(1, 0, 0, 80, 8)
  })
  expect(ctx.current!.currentSessionId).toBe("123")
  expect(queue.current!.pendingSyncs).toHaveLength(1)

  mockUser.current = { id: "local", username: "me" }
  await act(async () => {
    root!.update(tree())
  })

  expect(ctx.current!.currentSessionId).toBeNull()
  expect(ctx.current!.workoutStartTime).toBeNull()
  expect(queue.current!.pendingSyncs).toEqual([])
})

it("does not apply a load still in flight for an account that is no longer seated", async () => {
  const fetchSavedProgram = jest.requireMock("@features/plan/services").programApi.fetchSavedProgram as jest.Mock
  let resolveFetch!: (v: unknown) => void
  fetchSavedProgram.mockImplementationOnce(() => new Promise((r) => (resolveFetch = r)))
  await saveToStorage(STORAGE_KEYS.SELECTED_SPLIT, "B", "u2")

  mockUser.current = { id: "u2", username: "other" }
  await act(async () => {
    root!.update(tree())
  })
  mockUser.current = { id: "u1", username: "tester" }
  await act(async () => {
    root!.update(tree())
  })
  await act(async () => {
    resolveFetch(program)
    await new Promise((r) => setTimeout(r, 0))
  })

  expect(ctx.current!.selectedSplit).toBe("A")
})
