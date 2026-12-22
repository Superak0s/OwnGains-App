jest.mock("@shared/services/sqliteStorage", () => require("test-utils/memorySqlite"))
jest.mock("@shared/services/offlineHelpers", () => ({ getRecordStoreUser: () => "u1" }))
jest.mock("expo-calendar", () => ({
  getCalendarPermissions: jest.fn(async () => ({ granted: true })),
  getCalendars: jest.fn(),
  ExpoCalendarEvent: { get: jest.fn() },
  EntityTypes: { EVENT: "event" },
}))

import { resetMemorySqlite } from "test-utils/memorySqlite"
import { loadFromStorage, saveToStorage } from "@shared/services/storage"
import { syncCalendar } from "../calendarSync"
import type { ScheduledWorkout } from "../types"

const Calendar = jest.requireMock("expo-calendar")
const EVENTS = "@schedule_calendar_events"
const startAt = "2099-01-01T10:00:00.000Z"
const entry = (id: string) => ({ id, status: "accepted", title: id, startAt, durationMin: 60 }) as unknown as ScheduledWorkout
const createEvent = jest.fn()

beforeEach(async () => {
  resetMemorySqlite()
  jest.clearAllMocks()
  Calendar.getCalendars.mockResolvedValue([{ title: "OwnGains", allowsModifications: true, createEvent }])
  await saveToStorage("@schedule_calendar_sync", true)
})

it("keeps an event whose update failed instead of making a second one", async () => {
  await saveToStorage(EVENTS, { a: { eventId: "e1", startAt } }, "u1")
  Calendar.ExpoCalendarEvent.get.mockResolvedValue({ update: jest.fn().mockRejectedValue(new Error("busy")) })

  await syncCalendar([entry("a")], new Date())

  expect(createEvent).not.toHaveBeenCalled()
  expect(await loadFromStorage(EVENTS, "u1")).toEqual({ a: { eventId: "e1", startAt } })
})

it("saves the events made before one that failed", async () => {
  createEvent.mockResolvedValueOnce({ id: "e1" }).mockRejectedValueOnce(new Error("calendar gone"))

  await expect(syncCalendar([entry("a"), entry("b")], new Date())).rejects.toThrow("calendar gone")

  expect(await loadFromStorage(EVENTS, "u1")).toEqual({ a: { eventId: "e1", startAt } })
})
