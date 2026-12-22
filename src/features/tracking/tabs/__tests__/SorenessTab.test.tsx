jest.mock("@shared/components/bodyMap/BodyMap3D", () => ({ BodyMap3D: () => null }))
jest.mock("@shared/services/sqliteStorage", () => require("test-utils/memorySqlite"))
jest.mock("@shared/context/AuthContext", () => require("test-utils/renderWithProviders").authModule)
jest.mock("@shared/context/WorkoutContext", () => require("test-utils/renderWithProviders").workoutModule)
jest.mock("@shared/context/ThemeContext", () => require("test-utils/renderWithProviders").themeModule)

import React from "react"
import { render, screen } from "@testing-library/react-native"
import type { SorenessEntry } from "../../services/types"
import { SorenessLogWidget } from "../SorenessTab"

it("names the latest sore muscle the way the picker does", async () => {
  const latest = {
    muscleGroup: "chest_lower",
    intensity: 5,
    loggedAt: new Date().toISOString(),
  } as SorenessEntry
  await render(<SorenessLogWidget latest={latest} onLogged={() => {}} />)
  expect(screen.getByText(/Lower chest/i)).toBeTruthy()
  expect(screen.queryByText(/chest_lower/i)).toBeNull()
})
