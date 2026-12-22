jest.mock("@shared/services/sqliteStorage", () => require("test-utils/memorySqlite"));
jest.mock("@shared/context/WorkoutContext", () => require("test-utils/renderWithProviders").workoutModule);
jest.mock("@shared/context/ThemeContext", () => require("test-utils/renderWithProviders").themeModule);
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: jest.requireActual<typeof import("react-native")>("react-native").View },
  SlideInDown: { duration: () => undefined },
}));
let mockUnread = 0;
jest.mock("@features/messages/MessagesContext", () => ({
  useMessages: () => ({ unreadCount: mockUnread }),
}));

import React from "react";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderWithProviders } from "test-utils/renderWithProviders";
import { ScreenBar } from "../ScreenBar";

const PERSONAL = ["Home", "Workout", "Analytics", "Supplements", "Friends", "Settings"];
const TRAINER = ["Clients", "Workout", "Plan", "Settings"];
const NOW = new Date("2026-12-22T12:00:00Z").getTime();
const secondsAgo = (s: number) => new Date(NOW - s * 1000).toISOString();
const running = { workoutStartTime: secondsAgo(42 * 60 + 10) };

const navigation = { emit: jest.fn(() => ({ defaultPrevented: false })), navigate: jest.fn() };

const bar = async (names: string[], current: string, workout: Record<string, unknown> = {}) => {
  const props = {
    state: { index: names.indexOf(current), routes: names.map((name) => ({ key: `${name}-key`, name })) },
    navigation,
    descriptors: {},
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  } as unknown as React.ComponentProps<typeof ScreenBar>;
  await renderWithProviders(<ScreenBar {...props} />, { workout: { untimedSession: false, ...workout } });
};

const openList = async () => fireEvent.press(screen.getByLabelText(/change screen/));
const rows = () => screen.queryAllByRole("tab");

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockUnread = 0;
});
afterEach(() => jest.useRealTimers());

describe("the workout side", () => {
  it("keeps room for the screen name when the times need the whole width", async () => {
    await bar(PERSONAL, "Home", { ...running, lastSetEndTime: secondsAgo(75) });
    expect(screen.getByLabelText(/change screen/)).toHaveStyle({ minWidth: 96 });
    expect(screen.getByLabelText(/open workout/)).toHaveStyle({ flexShrink: 1 });
    const rest = screen.getByText("Rest 1:15");
    expect(rest).toHaveStyle({ flexShrink: 1 });
    expect(rest.props.numberOfLines).toBe(1);
  });

  it("shows the day number Home shows and opens the workout", async () => {
    const day = (dayNumber: number, split: string) => ({
      dayNumber,
      exercises: [{ name: "Bench", setsBySplit: { [split]: 3 } }],
    });
    await bar(PERSONAL, "Home", {
      workoutData: { days: [day(7, "Me"), day(8, "Alex")] },
      selectedSplit: "Alex",
      currentDay: 8,
    });
    await fireEvent.press(screen.getByText("Day 1"));
    expect(navigation.navigate).toHaveBeenCalledWith("Workout");
  });

  it("says Workout when there is no plan", async () => {
    await bar(PERSONAL, "Home");
    expect(screen.getByText("Workout")).toBeTruthy();
  });

  it("shows only the time before the first set", async () => {
    await bar(PERSONAL, "Home", running);
    expect(screen.getByText("42:10")).toBeTruthy();
    expect(screen.queryByText(/Rest/)).toBeNull();
  });

  it("counts the time and the rest up every second", async () => {
    await bar(PERSONAL, "Home", { workoutStartTime: secondsAgo(3723), lastSetEndTime: secondsAgo(72) });
    expect(screen.getByText("1:02:03")).toBeTruthy();
    expect(screen.getByText("Rest 1:12")).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByText("1:02:04")).toBeTruthy();
    expect(screen.getByText("Rest 1:13")).toBeTruthy();
  });

  it("shows no clock for an untimed workout", async () => {
    await bar(PERSONAL, "Home", { ...running, untimedSession: true, lastSetEndTime: secondsAgo(72) });
    expect(screen.getByText("In progress")).toBeTruthy();
    expect(screen.queryByText(/\d:\d\d/)).toBeNull();
  });
});

describe("the screen list", () => {
  it("opens from the name with every screen in order and the current one selected", async () => {
    await bar(PERSONAL, "Analytics");
    expect(rows()).toHaveLength(0);
    await openList();
    expect(rows().map((r) => r.props.accessibilityLabel)).toEqual([
      "Home",
      "Workout",
      "Progress",
      "Supps",
      "Friends",
      "Settings",
    ]);
    expect(screen.getByRole("tab", { selected: true }).props.accessibilityLabel).toBe("Progress");
  });

  it("goes to the pressed screen and closes", async () => {
    await bar(PERSONAL, "Home");
    await openList();
    await fireEvent.press(screen.getByText("Supps"));
    expect(navigation.navigate).toHaveBeenCalledWith("Supplements");
    expect(rows()).toHaveLength(0);
  });

  it("only reports the press when the current screen is pressed", async () => {
    await bar(PERSONAL, "Home");
    await openList();
    await fireEvent.press(screen.getByRole("tab", { name: "Home" }));
    expect(navigation.emit).toHaveBeenCalledWith({
      type: "tabPress",
      target: "Home-key",
      canPreventDefault: true,
    });
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(0);
  });
});

describe("Trainer Mode", () => {
  it("uses the trainer's names and never shows the trainer's own clock", async () => {
    mockUnread = 3;
    await bar(TRAINER, "Clients", running);
    expect(screen.getByText("Session")).toBeTruthy();
    expect(screen.queryByText(/\d:\d\d/)).toBeNull();
    await openList();
    expect(rows().map((r) => r.props.accessibilityLabel)).toEqual([
      "Clients, 3 unread",
      "Session",
      "Programs",
      "Settings",
    ]);
  });
});

describe("unread messages", () => {
  it("shows beside the name and beside Friends", async () => {
    mockUnread = 3;
    await bar(PERSONAL, "Home");
    expect(screen.getByText("3 unread")).toBeTruthy();
    await openList();
    expect(screen.getByRole("tab", { name: "Friends, 3 unread" })).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
  });

  it("is only the number during a workout", async () => {
    mockUnread = 3;
    await bar(PERSONAL, "Home", running);
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.queryByText("3 unread")).toBeNull();
  });

  it("stops at 99+", async () => {
    mockUnread = 120;
    await bar(PERSONAL, "Home");
    expect(screen.getByText("99+ unread")).toBeTruthy();
  });

  it("is hidden when Friends is not in the bar", async () => {
    mockUnread = 3;
    await bar(["Home", "Workout", "Settings"], "Home");
    expect(screen.queryByText(/unread/)).toBeNull();
  });
});
