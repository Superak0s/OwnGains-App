import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { showToast } from "@shared/components/toast";
import { authService } from "@features/auth/services";
import { writeBinaryExport, writeTextExport } from "@utils/writeJsonExport";
import { AI_CATEGORIES, buildAiText, buildAiZipBase64 } from "../../utils/aiExport";
import AiExportSheet from "../AiExportSheet";

jest.mock("@features/auth/services", () => ({ authService: { exportAccountData: jest.fn() } }));
jest.mock("@utils/deviceBackup", () => ({ isDeviceBackup: () => true }));
jest.mock("@utils/writeJsonExport", () => ({
  DESTINATION_TEXT: { folder: "saved to the folder you picked" },
  writeTextExport: jest.fn(async () => ({ fileName: "a.txt", destination: "folder" })),
  writeBinaryExport: jest.fn(async () => ({ fileName: "a.zip", destination: "shared" })),
}));
jest.mock("../../utils/aiExport", () => ({
  AI_CATEGORIES: jest.requireActual("../../utils/aiExport").AI_CATEGORIES,
  buildAiText: jest.fn(() => "text"),
  buildAiZipBase64: jest.fn(() => "zip"),
}));
jest.mock("../../utils/offlineMigration", () => ({ fetchAllSessions: jest.fn(async () => [{ id: 1 }]) }));
jest.mock("@shared/services/crashReporting", () => ({ trackFeature: jest.fn() }));
jest.mock("@shared/components/toast", () => ({ showToast: jest.fn() }));
jest.mock("@shared/services/apiError", () => ({ userFacingError: (_: unknown, fallback: string) => fallback }));
jest.mock("@shared/context/ThemeContext", () => ({ useTheme: () => ({ colors: {}, isDark: true }) }));
jest.mock("@shared/components/ModalSheet", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

const onClose = jest.fn();
const press = (role: "button" | "checkbox" | "radio", name: string) =>
  act(async () => fireEvent.press(screen.getByRole(role, { name })));

beforeEach(async () => {
  jest.clearAllMocks();
  (authService.exportAccountData as jest.Mock).mockResolvedValue({});
  await render(<AiExportSheet visible onClose={onClose} />);
});

it("saves workouts and the plan as text unless told otherwise", async () => {
  await press("button", "Save");
  expect(buildAiText).toHaveBeenCalledWith({
    backup: {},
    sessions: [{ id: 1 }],
    categories: ["workouts", "plan"],
    goal: "",
  });
  expect(writeTextExport).toHaveBeenCalledWith("owngains-ai", "txt", "text", "text/plain", false);
  expect(showToast).toHaveBeenCalledWith("a.txt saved to the folder you picked");
  expect(onClose).toHaveBeenCalled();
});

it("shares everything as a zip", async () => {
  await press("radio", "Zip");
  await press("checkbox", "All");
  await press("button", "Share");
  expect((buildAiZipBase64 as jest.Mock).mock.calls[0][0].categories).toEqual(AI_CATEGORIES.map((c) => c.id));
  expect(writeBinaryExport).toHaveBeenCalledWith("owngains-ai", "zip", "zip", "application/zip", true);
  expect(showToast).not.toHaveBeenCalled();
});

it("leaves photos out of a text export of everything", async () => {
  await press("checkbox", "All");
  await press("button", "Save");
  expect((buildAiText as jest.Mock).mock.calls[0][0].categories).not.toContain("photos");
});

it("needs at least one category", async () => {
  await press("checkbox", "Workouts");
  await press("checkbox", "Plan");
  await press("button", "Save");
  expect(authService.exportAccountData).not.toHaveBeenCalled();
});

it("stays open and says so when the export fails", async () => {
  (authService.exportAccountData as jest.Mock).mockRejectedValue(new Error("offline"));
  await press("button", "Save");
  expect(screen.getByText("The file couldn't be created.")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});
