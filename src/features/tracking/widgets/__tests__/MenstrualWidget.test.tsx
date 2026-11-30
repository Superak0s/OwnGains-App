jest.mock("@shared/context/ThemeContext", () => require("test-utils/renderWithProviders").themeModule)

import React from "react"
import { screen } from "@testing-library/react-native"
import { renderWithProviders } from "test-utils/renderWithProviders"
import { renderMenstrualWidget } from "../MenstrualWidget"

const noop = () => {}

it("shows the preferred period length for a past period never marked over", async () => {
  const ctx = {
    entries: [{ id: 1, cycleStart: "2026-11-25T09:00:00.000Z" }],
    prefs: { periodLengthDays: 7, cycleLengthDays: 28 },
    setPrefs: noop,
    actualDays: new Set<string>(),
    predictedDays: new Set<string>(),
    setPredictedDays: noop,
    openCycleModal: noop,
    setSelectedLogDate: noop,
    hasDataOnDate: () => false,
    isOnPeriod: false,
    markPeriodOver: noop,
    colors: {},
    styles: {},
    handleCalendarDatePress: noop,
  } as unknown as Parameters<typeof renderMenstrualWidget>[1]

  await renderWithProviders(<>{renderMenstrualWidget("menstrual_history", ctx)}</>)

  expect(screen.getByText(/7 days/)).toBeTruthy()
})
