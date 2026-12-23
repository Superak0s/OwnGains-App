import {
  kgToDisplay,
  displayToKg,
  beatsBest,
  getEmptyStateInfo,
  getDayOverviewTint,
  getDayOverviewTextColor,
  computeProgressPercentage,
  getAddingSetsSubtitle,
  checkIsSelectedSetAssisted,
  getLocalHistoryEntries,
  getServerHistoryEntries,
  pickBestPerformanceSummary,
  getPartnerStatusText,
  editMachineMeta,
  stepWeight,
  machineDefaultStepKg,
  formatDrops,
  parseDrops,
  resolveExerciseMuscles,
  exercisesForMuscle,
  similarExercises,
  resolveExerciseUnit,
  parseRestDuration,
  suggestMachineNames,
} from "../utils";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type { PartnerProgress } from "@shared/context/hooks/useJointSession";
import { isDarkColor } from "@utils/color";
import { estimateOneRepMax } from "@utils/oneRepMax";
import type { WorkoutData } from "@shared/types";

const colors = {
  background: "#ffffff",
  surface: "#ffffff",
  textPrimary: "#111111",
  textSecondary: "#aaa",
  success: "#0f0",
  accent: "#00f",
} as unknown as ThemeColors;

const darkColors = { ...colors, background: "#16161e" } as ThemeColors;

describe("weight unit conversion", () => {
  it("keeps fractional plates like 1.25 kg instead of rounding them away", () => {
    expect(kgToDisplay(100, "kg")).toBe("100");
    expect(kgToDisplay(100.25, "kg")).toBe("100.25");
    expect(kgToDisplay(21.25, "kg")).toBe("21.25");
  });

  it("converts kg to lbs for display", () => {
    expect(kgToDisplay(100, "lbs")).toBe("220.46");
  });

  it("round-trips a lbs entry without drifting", () => {
    expect(kgToDisplay(displayToKg("225", "lbs"), "lbs")).toBe("225");
    expect(kgToDisplay(displayToKg("102.5", "kg"), "kg")).toBe("102.5");
  });

  it("parses display input back to kg", () => {
    expect(displayToKg("100", "kg")).toBe(100);
    expect(displayToKg("220.46", "lbs")).toBeCloseTo(100, 2);
  });

  it("treats blank, non-numeric and non-positive input as zero", () => {
    expect(displayToKg("", "kg")).toBe(0);
    expect(displayToKg("abc", "kg")).toBe(0);
    expect(displayToKg("-5", "kg")).toBe(0);
    expect(displayToKg("0", "lbs")).toBe(0);
  });
});

describe("getEmptyStateInfo", () => {
  it("asks for a plan first", () => {
    expect(getEmptyStateInfo(null, "A", {}, 1)?.title).toBe("No workout plan");
  });

  it("asks for a split once a plan exists", () => {
    expect(getEmptyStateInfo({}, null, {}, 1)?.title).toBe("No split selected");
  });

  it("names the split and day when the day is empty", () => {
    const info = getEmptyStateInfo({}, "Push", null, 3);
    expect(info?.title).toBe("No workout for this day");
    expect(info?.text).toBe("Push has no exercises scheduled for Day 3");
  });

  it("returns null when everything is present", () => {
    expect(getEmptyStateInfo({}, "A", {}, 1)).toBeNull();
  });

  it("names the trainee and offers no navigation when acting as one", () => {
    const info = getEmptyStateInfo(null, null, null, 1, "sam");
    expect(info?.text).toBe("sam hasn't set up a workout program yet.");
    expect(info?.actionTab).toBeUndefined();
    expect(getEmptyStateInfo({}, null, {}, 1, "sam")?.actionTab).toBeUndefined();
    expect(getEmptyStateInfo({}, "A", {}, 1, "sam")).toBeNull();
  });
});

describe("day overview tint", () => {
  it("greys out a locked day regardless of completion", () => {
    expect(getDayOverviewTint(colors, true, true)).toBe(colors.textSecondary);
  });

  it("turns green only when unlocked and complete", () => {
    expect(getDayOverviewTint(colors, false, true)).toBe(colors.success);
    expect(getDayOverviewTint(colors, false, false)).toBe(colors.accent);
  });

  it("darkens the fill on dark themes so the group does not glare", () => {
    const tint = getDayOverviewTint(darkColors, false, false);
    expect(tint).not.toBe(darkColors.accent);
    expect(isDarkColor(tint)).toBe(true);
  });

  it("pairs the fill with a legible foreground per theme", () => {
    expect(getDayOverviewTextColor(colors)).toBe(colors.surface);
    expect(getDayOverviewTextColor(darkColors)).toBe(darkColors.textPrimary);
  });
});

describe("computeProgressPercentage", () => {
  it("returns 0 rather than NaN when there are no sets", () => {
    expect(computeProgressPercentage(0, 0)).toBe(0);
  });

  it("scales completed sets to a percentage", () => {
    expect(computeProgressPercentage(3, 4)).toBe(75);
  });
});

describe("getAddingSetsSubtitle", () => {
  it("is undefined when not adding sets", () => {
    expect(getAddingSetsSubtitle(null)).toBeUndefined();
  });

  it("names the exercise being extended", () => {
    expect(getAddingSetsSubtitle({ exercise: { name: "Squat" } })).toBe(
      "Adding sets to: Squat",
    );
  });
});

describe("checkIsSelectedSetAssisted", () => {
  const dayWorkout = {
    exercises: [
      { name: "Assisted Pull Up", sets: 3 },
      { name: "Bench Press", sets: 3 },
    ],
  };

  it("is false without a selection or a day", () => {
    expect(checkIsSelectedSetAssisted(null, dayWorkout)).toBe(false);
    expect(
      checkIsSelectedSetAssisted({ exerciseIndex: 0, setIndex: 0 }, null),
    ).toBe(false);
  });

  it("is false when the index points past the exercise list", () => {
    expect(
      checkIsSelectedSetAssisted({ exerciseIndex: 9, setIndex: 0 }, dayWorkout),
    ).toBe(false);
  });

  it("detects 'assisted' case-insensitively", () => {
    expect(
      checkIsSelectedSetAssisted({ exerciseIndex: 0, setIndex: 0 }, dayWorkout),
    ).toBe(true);
    expect(
      checkIsSelectedSetAssisted({ exerciseIndex: 1, setIndex: 0 }, dayWorkout),
    ).toBe(false);
  });
});

describe("getLocalHistoryEntries", () => {
  const workoutData = {
    days: [
      {
        dayNumber: 1,
        split: {
          A: {
            exercises: [{ name: "bench press" }, { name: "Squat" }],
          },
        },
      },
    ],
  };

  it("collects only the sets of the matching exercise, matched canonically", () => {
    const entries = getLocalHistoryEntries(
      {
        "1": {
          0: {
            "0": { weight: 100, reps: 5, completedAt: "2024-01-01T10:00:00Z" },
            "1": { weight: 100, reps: 1, completedAt: "2024-01-01T10:05:00Z" },
          },
          1: {
            "0": { weight: 140, reps: 5, completedAt: "2024-01-01T10:10:00Z" },
          },
        },
      },
      workoutData,
      "A",
      "Bench Press",
      ["Bench Press", "Squat"],
    );

    expect(entries).toHaveLength(2);
    expect(entries[0].oneRepMax).toBeCloseTo(100 * (1 + 5 / 30));
    expect(entries[1].oneRepMax).toBe(100);
    expect(entries[0].note).toBe("");
    expect(entries[0].isWarmup).toBe(false);
  });

  it("returns nothing when the day, split or exercises are missing", () => {
    expect(
      getLocalHistoryEntries({ "9": {} }, workoutData, "A", "Bench Press", []),
    ).toEqual([]);
    expect(
      getLocalHistoryEntries({ "1": {} }, workoutData, null, "Bench Press", []),
    ).toEqual([]);
  });

  it("keeps only the selected machine's sets, and pools them when asked", () => {
    const completed = {
      "1": {
        0: {
          "0": {
            weight: 100,
            reps: 5,
            completedAt: "2024-01-01T10:00:00Z",
            machineName: "Machine A",
          },
          "1": {
            weight: 80,
            reps: 5,
            completedAt: "2024-01-01T10:05:00Z",
            machineName: "Smith",
          },
        },
      },
    };
    const perVariant = getLocalHistoryEntries(
      completed,
      workoutData,
      "A",
      "Bench Press",
      ["Bench Press", "Squat"],
      "Machine A",
    );
    expect(perVariant.map((e) => e.weight)).toEqual([100]);

    const pooled = getLocalHistoryEntries(
      completed,
      workoutData,
      "A",
      "Bench Press",
      ["Bench Press", "Squat"],
      null,
    );
    expect(pooled.map((e) => e.weight).sort((a, b) => a - b)).toEqual([
      80, 100,
    ]);
  });

  it("keeps sets recorded before machines existed", () => {
    const entries = getLocalHistoryEntries(
      {
        "1": {
          0: {
            "0": { weight: 100, reps: 5, completedAt: "2024-01-01T10:00:00Z" },
          },
        },
      },
      workoutData,
      "A",
      "Bench Press",
      ["Bench Press", "Squat"],
      "Machine A",
    );
    expect(entries).toHaveLength(1);
  });

  it("coerces non-finite weights and reps to zero", () => {
    const entries = getLocalHistoryEntries(
      {
        "1": {
          0: {
            "0": {
              weight: Number.NaN,
              reps: undefined,
              completedAt: "2024-01-01T10:00:00Z",
            },
          },
        },
      },
      workoutData,
      "A",
      "bench press",
      [],
    );
    expect(entries[0]).toMatchObject({ weight: 0, reps: 0, oneRepMax: 0 });
  });
});

describe("getServerHistoryEntries", () => {
  it("flattens matching set timings across sessions", async () => {
    const fetchSessionHistory = jest.fn().mockResolvedValue([
      {
        startTime: "2024-01-01T09:00:00Z",
        endTime: "2024-01-01T11:00:00Z",
        setTimings: [
          {
            exerciseName: "Bench Press",
            weight: 100,
            reps: 5,
            endTime: "2024-01-01T10:00:00Z",
          },
          { exerciseName: "Squat", weight: 140, reps: 5 },
        ],
      },
      { setTimings: null },
    ]);

    const entries = await getServerHistoryEntries(
      fetchSessionHistory,
      "Bench Press",
      "Bench Press",
      [],
    );

    expect(fetchSessionHistory).toHaveBeenCalledWith(50, true);
    expect(entries).toHaveLength(1);
    expect(entries![0].weight).toBe(100);
  });

  it("falls back to the passed exercise name when a timing has none", async () => {
    const entries = await getServerHistoryEntries(
      jest.fn().mockResolvedValue([
        {
          startTime: "2024-01-01T09:00:00Z",
          setTimings: [{ weight: 60, reps: 8 }],
        },
      ]),
      "Bench Press",
      "Bench Press",
      [],
    );
    expect(entries).toHaveLength(1);
  });

  it("adds record sets from sessions older than the window", async () => {
    const recent = {
      id: 2,
      startTime: "2024-06-01T09:00:00Z",
      setTimings: [{ exerciseName: "Bench Press", weight: 100, reps: 5 }],
    };
    const old = {
      id: 1,
      startTime: "2022-01-01T09:00:00Z",
      setTimings: [{ exerciseName: "Bench Press", weight: 140, reps: 5 }],
    };

    const entries = await getServerHistoryEntries(
      jest.fn().mockResolvedValue([recent]),
      "Bench Press",
      "Bench Press",
      [],
      null,
      jest.fn().mockResolvedValue([recent, old]),
    );

    expect(entries!.map((e) => e.weight).sort()).toEqual([100, 140]);
  });

  it("reports incomplete history when the records fetch fails", async () => {
    const entries = await getServerHistoryEntries(
      jest.fn().mockResolvedValue([
        {
          id: 2,
          startTime: "2024-06-01T09:00:00Z",
          setTimings: [{ exerciseName: "Bench Press", weight: 100, reps: 5 }],
        },
      ]),
      "Bench Press",
      "Bench Press",
      [],
      null,
      jest.fn().mockResolvedValue(null),
    );

    expect(entries).toBeNull();
  });

  it("returns empty on no sessions and null on a fetch failure", async () => {
    expect(
      await getServerHistoryEntries(
        jest.fn().mockResolvedValue([]),
        "x",
        "x",
        [],
      ),
    ).toEqual([]);

    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await getServerHistoryEntries(
        jest.fn().mockRejectedValue(new Error("offline")),
        "x",
        "x",
        [],
      ),
    ).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("pickBestPerformanceSummary", () => {
  const entry = (date: string, oneRepMax: number, isWarmup = false) => ({
    date: new Date(date),
    weight: 0,
    reps: 0,
    oneRepMax,
    note: "",
    isWarmup,
  });

  it("ignores today's sets and warmups", () => {
    expect(
      pickBestPerformanceSummary([entry(new Date().toISOString(), 100)]),
    ).toBeNull();
    expect(
      pickBestPerformanceSummary([entry("2020-01-01", 100, true)]),
    ).toBeNull();
  });

  it("returns the most recent set and the heaviest estimated 1RM", () => {
    const result = pickBestPerformanceSummary([
      entry("2020-01-01", 120),
      entry("2020-03-01", 90),
      entry("2020-02-01", 100),
    ]);
    expect(result?.last.oneRepMax).toBe(90);
    expect(result?.best.oneRepMax).toBe(120);
    expect(result?.totalAttempts).toBe(3);
  });

  it("treats the lightest assistance as the best for assisted exercises", () => {
    const set = (date: string, weight: number, reps: number) => ({
      ...entry(date, 0),
      weight,
      reps,
    });
    const result = pickBestPerformanceSummary(
      [set("2020-01-01", 40, 8), set("2020-02-01", 20, 6), set("2020-03-01", 20, 8)],
      true,
    );
    expect(result?.best).toMatchObject({ weight: 20, reps: 8 });
  });
});

describe("getPartnerStatusText", () => {
  const progress = (p: Partial<PartnerProgress>): PartnerProgress => ({
    exerciseIndex: null,
    setIndex: null,
    exerciseName: null,
    readyForNext: false,
    lastUpdated: 0,
    ...p,
  });

  it("prefers the ready flag", () => {
    expect(getPartnerStatusText(true, null)).toBe("Ready for next set");
  });

  it("waits when no progress has arrived", () => {
    expect(getPartnerStatusText(false, null)).toBe("Waiting…");
  });

  it("shows the exercise name and 1-based set number", () => {
    expect(
      getPartnerStatusText(
        false,
        progress({ exerciseName: "Squat", setIndex: 2 }),
      ),
    ).toBe("Squat, Set 3");
  });

  it("falls back to the exercise index, then to a dash", () => {
    expect(getPartnerStatusText(false, progress({ exerciseIndex: 1 }))).toBe(
      "Ex 2, —",
    );
    expect(getPartnerStatusText(false, progress({}))).toBe("—, —");
  });
});

describe("editMachineMeta", () => {
  const meta = { "Machine A": { note: "seat 3", pin: 5 } };

  it("carries the note and pin to a renamed machine", () => {
    expect(editMachineMeta(meta, "Machine A", "Hammer", { pin: 5 })).toEqual({
      Hammer: { pin: 5 },
    });
  });

  it("drops the entry when nothing is set", () => {
    expect(editMachineMeta(meta, "Machine A", "Machine A", {})).toEqual({});
  });

  it("leaves other machines alone", () => {
    const both = { ...meta, Smith: { pin: 2 } };
    expect(
      editMachineMeta(both, "Machine A", "Machine A", { note: "x" }),
    ).toEqual({ "Machine A": { note: "x" }, Smith: { pin: 2 } });
  });

  it("keeps an entry that only has a step", () => {
    expect(editMachineMeta({}, "Smith", "Smith", { step: 1.25 })).toEqual({
      Smith: { step: 1.25 },
    });
  });
});

describe("stepWeight", () => {
  it("moves by the machine's step", () => {
    expect(stepWeight("60", "kg", 1.25, 1)).toBe("61.25");
    expect(stepWeight("60", "kg", 5, -1)).toBe("55");
  });

  it("falls back to 2.5 kg or 5 lbs with no step set", () => {
    expect(stepWeight("60", "kg", undefined, 1)).toBe("62.5");
    expect(stepWeight("100", "lbs", undefined, -1)).toBe("95");
  });

  it("keeps a step entered in lbs round when shown in lbs", () => {
    expect(stepWeight("100", "lbs", 5 * 0.45359237, 1)).toBe("105");
  });

  it("applies a lbs step to a weight logged in kg", () => {
    expect(stepWeight("60", "kg", 5 * 0.45359237, 1)).toBe("62.27");
  });

  it("defaults a machine to 5 kg, or 10 lbs", () => {
    expect(stepWeight("60", "kg", machineDefaultStepKg("kg"), 1)).toBe("65");
    expect(stepWeight("100", "lbs", machineDefaultStepKg("lbs"), 1)).toBe("110");
  });

  it("starts an empty field from last time and never goes below 0", () => {
    expect(stepWeight("", "kg", 2.5, 1, "57.5")).toBe("60");
    expect(stepWeight("", "kg", 2.5, 1)).toBe("2.5");
    expect(stepWeight("1", "kg", 2.5, -1)).toBe("0");
  });
});

describe("formatDrops", () => {
  it("lists each drop in the viewer's unit, reading server strings as numbers", () => {
    expect(
      formatDrops(
        [
          { weight: 80, reps: 6 },
          { weight: "60" as unknown as number, reps: "5" as unknown as number },
        ],
        "kg",
      ),
    ).toBe("80kg × 6, 60kg × 5");
    expect(formatDrops([{ weight: 10, reps: 3 }], "lbs")).toBe("22.05lbs × 3");
  });

  it("is empty for a straight set", () => {
    expect(formatDrops(undefined, "kg")).toBe("");
  });
});

describe("parseDrops", () => {
  it("converts each drop to kg", () => {
    expect(
      parseDrops(
        [
          { weight: "80", reps: "6" },
          { weight: "0", reps: "4" },
        ],
        "kg",
      ),
    ).toEqual([
      { weight: 80, reps: 6 },
      { weight: 0, reps: 4 },
    ]);
    expect(parseDrops([{ weight: "100", reps: "5" }], "lbs")?.[0].weight).toBeCloseTo(45.359, 3);
  });

  it("is null while any row is incomplete or invalid", () => {
    expect(parseDrops([{ weight: "80", reps: "" }], "kg")).toBeNull();
    expect(parseDrops([{ weight: "", reps: "6" }], "kg")).toBeNull();
    expect(parseDrops([{ weight: "abc", reps: "6" }], "kg")).toBeNull();
    expect(parseDrops([{ weight: "80", reps: "0" }], "kg")).toBeNull();
  });

  it("is an empty list for a plain set", () => {
    expect(parseDrops([], "kg")).toEqual([]);
  });
});

describe("resolveExerciseMuscles", () => {
  const plan = [
    { name: "Bench Press", sets: 3, primaryMuscles: ["Chest"], secondaryMuscles: ["Triceps"] },
    { name: "Mystery Move", sets: 3 },
  ];

  it("prefers the plan's own muscles, case-insensitively", () => {
    expect(resolveExerciseMuscles(" bench press ", plan)).toEqual({
      primary: ["Chest"],
      secondary: ["Triceps"],
    });
  });

  it("falls back to a confident database match, title-cased", () => {
    const result = resolveExerciseMuscles("Barbell Curl", []);
    expect(result?.primary).toEqual(["Biceps"]);
    expect(result?.primary.every((m) => /^[A-Z]/.test(m))).toBe(true);
  });

  it("returns null for blank or unknown names", () => {
    expect(resolveExerciseMuscles("  ", plan)).toBeNull();
    expect(resolveExerciseMuscles("Zzqx Flarp", plan)).toBeNull();
  });
});

describe("exercisesForMuscle", () => {
  const plan = [
    { name: "Cable Fly", sets: 3, primaryMuscles: ["Chest"] },
    { name: "Barbell Curl", sets: 3, primaryMuscles: ["Biceps"] },
  ];

  it("lists plan exercises first, then database ones, without duplicates", () => {
    const result = exercisesForMuscle("chest", plan);
    expect(result[0]).toEqual({ name: "Cable Fly", meta: "In your plan" });
    expect(result.length).toBeGreaterThan(10);
    const keys = result.map((r) => r.name.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain("barbell curl");
  });

  it("leaves out stretches", () => {
    const names = exercisesForMuscle("hamstrings", []).map((r) => r.name);
    expect(names).not.toContain("90/90 Hamstring");
  });
});

describe("similarExercises", () => {
  const plan = [
    { name: "Leg Press", sets: 3, primaryMuscles: ["Quads"] },
    { name: "Hack Squat", sets: 3, primaryMuscles: ["Quadriceps"] },
    { name: "Barbell Curl", sets: 3, primaryMuscles: ["Biceps"] },
  ];
  const logged = (name: string, sets: number, muscles: string[] = []) => ({
    id: name,
    setTimings: Array.from({ length: sets }, (_, setIndex) => ({
      exerciseName: name,
      exercisePrimaryMuscles: muscles,
      setIndex,
      endTime: "2026-10-01T10:00:00.000Z",
    })),
  });
  const names = (...args: Parameters<typeof similarExercises>) =>
    similarExercises(...args).map((e) => e.name);

  it("puts the most logged exercises first, then the plan's, then the database's", () => {
    const result = names("Leg Press", ["Quads"], plan, [
      logged("Front Barbell Squat", 2),
      logged("goblet squat", 5),
      logged("Barbell Curl", 9),
    ]);
    expect(result.slice(0, 3)).toEqual(["Goblet Squat", "Front Barbell Squat", "Hack Squat"]);
    expect(result.length).toBeGreaterThan(50);
  });

  it("leaves out the edited exercise and those for other muscles", () => {
    const result = names("Leg Press", ["Quads"], plan, [logged("Leg Press", 4)]);
    expect(result).not.toContain("Leg Press");
    expect(result).not.toContain("Barbell Curl");
  });

  it("offers a logged custom exercise that is in neither the plan nor the database", () => {
    const result = names("Leg Press", ["Quads"], plan, [logged("Zzqx Sled", 1, ["Quads"]), logged("Zzqx Arm", 3, ["Biceps"])]);
    expect(result[0]).toBe("Zzqx Sled");
    expect(result).not.toContain("Zzqx Arm");
  });

  it("goes by the exercise's name when its muscles are missing or unknown to the database", () => {
    expect(names("Bench Press", [], [], []).length).toBeGreaterThan(10);
    expect(names("Incline Bench Press", ["Upper Chest"], [], [])).toContain("Dumbbell Bench Press");
  });
});

describe("resolveExerciseUnit", () => {
  it("uses the unit saved for that exercise", () => {
    expect(resolveExerciseUnit({ "bench press": "lbs" }, "Bench Press", "kg")).toBe("lbs");
  });

  it("falls back to the app-wide unit for an exercise with none", () => {
    expect(resolveExerciseUnit({ "bench press": "lbs" }, "Squat", "kg")).toBe("kg");
    expect(resolveExerciseUnit({}, undefined, "lbs")).toBe("lbs");
  });
});

describe("parseRestDuration", () => {
  it("reads plain seconds and m:ss", () => {
    expect(parseRestDuration("90")).toBe(90);
    expect(parseRestDuration("1:30")).toBe(90);
    expect(parseRestDuration(" 2:05 ")).toBe(125);
  });

  it("rejects anything else", () => {
    expect(parseRestDuration("1:75")).toBeNull();
    expect(parseRestDuration("abc")).toBeNull();
    expect(parseRestDuration("")).toBeNull();
  });
});

describe("beatsBest", () => {
  it("does not count the same lift re-entered in lbs as a new best", () => {
    const stored = estimateOneRepMax(Math.round(displayToKg("225", "lbs")), 5);
    expect(beatsBest(estimateOneRepMax(displayToKg("225", "lbs"), 5), stored)).toBe(false);
  });

  it("counts one more rep as a new best", () => {
    expect(beatsBest(estimateOneRepMax(100, 6), estimateOneRepMax(100, 5))).toBe(true);
  });
});

describe("suggestMachineNames", () => {
  const ex = (name: string, machines?: string[]) => ({ name, machines, sets: 3 });
  const program: WorkoutData = {
    days: [
      {
        dayNumber: 1,
        split: {
          A: { totalSets: 0, exercises: [ex("Chest Press", ["Hammer Strength"]), ex("Row", ["hammer strength", "Technogym"])] },
          B: { totalSets: 0, exercises: [ex("Curl")] },
        },
      },
      {
        dayNumber: 2,
        split: { A: { totalSets: 0, exercises: [ex("Leg Press", ["Hammer Strength"])] } },
      },
    ],
  };
  const records = [
    {
      id: 1,
      setTimings: [
        { setIndex: 0, endTime: "", exerciseName: "Pulldown", machineName: "Life Fitness" },
        { setIndex: 1, endTime: "", exerciseName: "Shoulder Press", machineName: "Technogym" },
        { setIndex: 2, endTime: "", exerciseName: "Squat" },
      ],
    },
  ];

  it("ranks names by how many exercises use them, across the program and logged sets", () => {
    expect(suggestMachineNames(program, records, [], "")).toEqual([
      "Hammer Strength",
      "Technogym",
      "Life Fitness",
    ]);
  });

  it("leaves out names the exercise already has, ignoring case", () => {
    expect(suggestMachineNames(program, records, ["HAMMER STRENGTH"], "")).toEqual([
      "Technogym",
      "Life Fitness",
    ]);
  });

  it("narrows to names containing the typed text", () => {
    expect(suggestMachineNames(program, records, [], " gym ")).toEqual(["Technogym"]);
  });

  it("still suggests program names when the logged sets failed to load", () => {
    expect(suggestMachineNames(program, null, [], "")).toEqual(["Hammer Strength", "Technogym"]);
    expect(suggestMachineNames(null, null, [], "")).toEqual([]);
  });

  it("adds names friends shared, merged by case with the user's own", () => {
    expect(
      suggestMachineNames(program, null, ["Hammer Strength"], "", ["technogym", "Matrix", "matrix"]),
    ).toEqual(["Technogym", "Matrix"]);
  });
});
