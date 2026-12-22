import { useState } from "react";
import { create, act } from "react-test-renderer";
import { useServerSync } from "../useServerSync";
import { STORAGE_KEYS } from "@shared/services/storage";
import type { CompletedDays, LockedDays, WorkoutData } from "../../../types";

jest.mock("expo-sqlite", () => ({
  openDatabaseSync: () => ({
    execSync: jest.fn(),
    runSync: jest.fn(),
    getAllSync: jest.fn(() => []),
    getFirstSync: jest.fn(() => null),
  }),
}));

jest.mock("@shared/services/programDirty", () => ({
  isProgramDirty: jest.fn(async () => false),
  clearProgramDirty: jest.fn(),
}));

const program = {
  days: [{ dayNumber: 1, split: { push: { exercises: [{ name: "Bench" }] } } }],
} as unknown as WorkoutData;

const session = {
  id: 7,
  dayNumber: 1,
  startTime: new Date().toISOString(),
  endTime: new Date().toISOString(),
  setTimings: [
    { exerciseName: "Bench", setIndex: 0, weight: 100, reps: 5, endTime: new Date().toISOString() },
  ],
};

const workoutApi = { getSessionHistory: jest.fn(async () => [session]) };
const programApi = { fetchSavedProgram: jest.fn(async () => null) };

it("writes and sets completed and locked days only when a sync changes them", async () => {
  const saveToStorage = jest.fn().mockResolvedValue(true);
  const setCompleted = jest.fn();
  const setLocked = jest.fn();
  let sync!: () => Promise<unknown>;

  function Harness() {
    const [completedDays, setCompletedDays] = useState<CompletedDays>({});
    const [lockedDays, setLockedDays] = useState<LockedDays>({});
    ({ syncFromServer: sync } = useServerSync({
      userId: "u1",
      selectedSplit: "push",
      workoutData: program,
      setWorkoutData: jest.fn(),
      completedDays,
      lockedDays,
      setCompletedDays: (d) => {
        setCompleted(d);
        setCompletedDays(d);
      },
      setLockedDays: (d) => {
        setLocked(d);
        setLockedDays(d);
      },
      currentSessionId: null,
      unlockedOverrides: {},
      saveToStorage,
      STORAGE_KEYS,
      clearActiveWorkout: jest.fn(),
      workoutApi: workoutApi as never,
      programApi: programApi as never,
    }));
    return null;
  }

  await act(async () => {
    create(<Harness />);
  });
  await act(async () => {
    await sync();
  });
  await act(async () => {
    await sync();
  });

  const writes = (key: string) =>
    saveToStorage.mock.calls.filter(([k]) => k === key).length;
  expect(writes(STORAGE_KEYS.COMPLETED_DAYS)).toBe(1);
  expect(writes(STORAGE_KEYS.LOCKED_DAYS)).toBe(1);
  expect(setCompleted).toHaveBeenCalledTimes(1);
  expect(setLocked).toHaveBeenCalledTimes(1);
});

it("resolves false when the sync fails and true when it succeeds", async () => {
  let sync!: () => Promise<boolean>;

  function Harness() {
    ({ syncFromServer: sync } = useServerSync({
      userId: "u1",
      selectedSplit: "push",
      workoutData: program,
      setWorkoutData: jest.fn(),
      completedDays: {},
      lockedDays: {},
      setCompletedDays: jest.fn(),
      setLockedDays: jest.fn(),
      currentSessionId: null,
      unlockedOverrides: {},
      saveToStorage: jest.fn().mockResolvedValue(true),
      STORAGE_KEYS,
      clearActiveWorkout: jest.fn(),
      workoutApi: workoutApi as never,
      programApi: programApi as never,
    }));
    return null;
  }

  await act(async () => {
    create(<Harness />);
  });
  workoutApi.getSessionHistory.mockRejectedValueOnce(new Error("offline"));
  let failed: boolean | undefined;
  let succeeded: boolean | undefined;
  await act(async () => {
    failed = await sync();
  });
  await act(async () => {
    succeeded = await sync();
  });

  expect(failed).toBe(false);
  expect(succeeded).toBe(true);
});

it("doesn't overwrite a program edited while the server copy was being fetched", async () => {
  const edited = {
    days: [{ dayNumber: 1, split: { push: { exercises: [{ name: "Bench" }, { name: "Dips" }] } } }],
  } as unknown as WorkoutData;
  const serverCopy = {
    days: [{ dayNumber: 1, split: { push: { exercises: [{ name: "Bench" }] } } }],
  };
  let resolveFetch!: (v: unknown) => void;
  const slowProgramApi = {
    fetchSavedProgram: jest.fn(() => new Promise((r) => (resolveFetch = r))),
  };
  const setWorkoutData = jest.fn();
  let sync!: () => Promise<boolean>;

  function Harness({ data }: { data: WorkoutData }) {
    ({ syncFromServer: sync } = useServerSync({
      userId: "u1",
      selectedSplit: "push",
      workoutData: data,
      setWorkoutData,
      completedDays: {},
      lockedDays: {},
      setCompletedDays: jest.fn(),
      setLockedDays: jest.fn(),
      currentSessionId: null,
      unlockedOverrides: {},
      saveToStorage: jest.fn().mockResolvedValue(true),
      STORAGE_KEYS,
      clearActiveWorkout: jest.fn(),
      workoutApi: workoutApi as never,
      programApi: slowProgramApi as never,
    }));
    return null;
  }

  let root!: ReturnType<typeof create>;
  await act(async () => {
    root = create(<Harness data={program} />);
  });
  let pending!: Promise<boolean>;
  await act(async () => {
    pending = sync();
  });
  await act(async () => {
    root.update(<Harness data={edited} />);
  });
  await act(async () => {
    resolveFetch(serverCopy);
    await pending;
  });

  expect(setWorkoutData).not.toHaveBeenCalled();
});

it("keeps a set edit that is still queued instead of showing the server's older value", async () => {
  const setCompleted = jest.fn();
  let sync!: () => Promise<unknown>;
  const edited = { weight: 105, reps: 5, completedAt: session.setTimings[0].endTime };

  function Harness() {
    ({ syncFromServer: sync } = useServerSync({
      userId: "u1",
      selectedSplit: "push",
      workoutData: program,
      setWorkoutData: jest.fn(),
      completedDays: { 1: { 0: { 0: edited } } } as unknown as CompletedDays,
      lockedDays: {},
      setCompletedDays: setCompleted,
      setLockedDays: jest.fn(),
      currentSessionId: null,
      unlockedOverrides: {},
      saveToStorage: jest.fn().mockResolvedValue(true),
      STORAGE_KEYS,
      clearActiveWorkout: jest.fn(),
      hasQueuedSets: true,
      workoutApi: workoutApi as never,
      programApi: programApi as never,
    }));
    return null;
  }

  await act(async () => {
    create(<Harness />);
  });
  await act(async () => {
    await sync();
  });

  const shown = (setCompleted.mock.calls as [CompletedDays][]).map(([d]) => d[1][0][0].weight);
  expect(shown.every((w) => w === 105)).toBe(true);
});

it("keeps the sets of a day restarted with Start again", async () => {
  const setCompleted = jest.fn();
  let sync!: () => Promise<unknown>;
  const rerun = { weight: 90, reps: 8, completedAt: new Date().toISOString() };

  function Harness() {
    ({ syncFromServer: sync } = useServerSync({
      userId: "u1",
      selectedSplit: "push",
      workoutData: program,
      setWorkoutData: jest.fn(),
      completedDays: { 1: { 0: { 0: rerun } } } as unknown as CompletedDays,
      lockedDays: {},
      setCompletedDays: setCompleted,
      setLockedDays: jest.fn(),
      currentSessionId: null,
      unlockedOverrides: { 1: true },
      saveToStorage: jest.fn().mockResolvedValue(true),
      STORAGE_KEYS,
      clearActiveWorkout: jest.fn(),
      workoutApi: workoutApi as never,
      programApi: programApi as never,
    }));
    return null;
  }

  await act(async () => {
    create(<Harness />);
  });
  await act(async () => {
    await sync();
  });

  for (const [d] of setCompleted.mock.calls as [CompletedDays][]) {
    expect(d[1][0][0]).toEqual(rerun);
  }
});
