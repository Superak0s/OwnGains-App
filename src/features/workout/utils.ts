import type { ThemeColors } from "@shared/context/ThemeContext";
import { darken, isDarkColor } from "@utils/color";
import type { PartnerProgress } from "@shared/context/hooks/useJointSession";
import type {
  DropSegment,
  Exercise,
  MachineMeta,
  WorkoutData,
  WorkoutSession,
} from "@shared/types";
import {
  getCanonicalName,
  normalizeExerciseName,
} from "@utils/exerciseMatching";
import { filterExercises, matchExercise } from "@utils/exerciseDb";
import { targetMusclesOf } from "@features/plan/utils/matchProgram";
import { estimateOneRepMax } from "@utils/oneRepMax";
import { parseDecimal } from "@utils/format";
import { recordSessionsOutside } from "@utils/recordSets";
import { log, metric } from "@shared/services/crashReporting";

export const LBS_TO_KG = 0.45359237;
export const KG_TO_LBS = 2.20462262;

/**
 * Convert a kg value (as stored) to the display unit, to at most 2 decimals so
 * a 1.25 kg step survives being prefilled and saved again.
 */
export function kgToDisplay(kg: number, unit: "kg" | "lbs"): string {
  const value = unit === "lbs" ? kg * KG_TO_LBS : kg;
  return String(Math.round(value * 100) / 100);
}

/**
 * Whether `current` is a new best, ignoring the drift a lbs-to-kg round trip
 * leaves (0.1 lbs of display rounding, scaled up by the 1RM estimate).
 */
export function beatsBest(current: number, previousBest: number): boolean {
  return current > previousBest + 0.1;
}

/** Heaviest load accepted from the weight input, in kg. */
export const MAX_WEIGHT_KG = 1000;

/** Most reps accepted from the rep input. */
export const MAX_REPS = 100;

/**
 * Whole reps only: `Number.parseInt` reads "8.5" as 8 and "12kg" as 12, so a
 * typo silently logs a different set than the one performed.
 */
export function parseReps(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= 1 && n <= MAX_REPS ? n : null;
}

/** Parse a user-entered string in the chosen unit and return kg for storage. */
export function displayToKg(value: string, unit: "kg" | "lbs"): number {
  const n = parseDecimal(value);
  if (n === null || n <= 0) return 0;
  return unit === "lbs" ? n * LBS_TO_KG : n;
}

/** The reason a weight entry is unusable, or null when it is fine. */
export function validateWeightInput(
  value: string,
  unit: "kg" | "lbs",
): string | null {
  if (value.trim() === "") return null;
  if (parseDecimal(value) === null) return "Enter a number, e.g. 80 or 82.5";
  if (displayToKg(value, unit) > MAX_WEIGHT_KG) {
    return `That's over ${kgToDisplay(MAX_WEIGHT_KG, unit)} ${unit}. Check the number.`;
  }
  return null;
}

// Outside edit mode the day-status widgets are fused into one seamless card,
// so every widget in the group must round its outer corners by the same amount.
export const WIDGET_GROUP_RADIUS = 14;

/** The machine an exercise is currently running on, or null for none chosen. */
export function activeMachine(exercise: {
  selectedMachine?: string;
  defaultMachine?: string;
}): string | null {
  return exercise.selectedMachine ?? exercise.defaultMachine ?? null;
}

/** Move a machine's note/pin to its new name. An empty entry drops it. */
export function editMachineMeta(
  meta: Record<string, MachineMeta> | undefined,
  from: string,
  to: string,
  entry: MachineMeta,
): Record<string, MachineMeta> {
  const next = { ...meta };
  delete next[from];
  if (entry.note || entry.pin !== undefined || entry.step !== undefined)
    next[to] = entry;
  return next;
}

/** Arrow step when a machine has none set, in the display unit. */
const DEFAULT_STEP = { kg: 2.5, lbs: 5 } as const;

/** Arrow step on a machine with none set: one 5 kg stack plate, or 10 lbs. */
export const machineDefaultStepKg = (unit: "kg" | "lbs"): number =>
  unit === "lbs" ? 10 * LBS_TO_KG : 5;

/**
 * The weight one arrow press away, as display text. An empty or unreadable
 * weight starts from `from` (last time's weight), and the result never goes
 * below 0.
 * @param stepKg - The machine's step in kg, or undefined for the unit default.
 */
export function stepWeight(
  weight: string,
  unit: "kg" | "lbs",
  stepKg: number | undefined,
  direction: 1 | -1,
  from = "0",
): string {
  const step = stepKg ? Number(kgToDisplay(stepKg, unit)) : DEFAULT_STEP[unit];
  const current = parseDecimal(weight) ?? parseDecimal(from) ?? 0;
  const next = Math.max(0, current + direction * step);
  return String(Math.round(next * 100) / 100);
}

/** A drop set's drops as "80kg × 6, 60kg × 5", or "" for a straight set. */
export const formatDrops = (
  drops: readonly DropSegment[] | undefined,
  unit: "kg" | "lbs",
): string =>
  (drops ?? [])
    // Shared sessions can arrive with MySQL decimals serialized as strings.
    .map((d) => `${kgToDisplay(Number(d.weight) || 0, unit)}${unit} × ${Number(d.reps) || 0}`)
    .join(", ");

export interface DropDraft {
  weight: string;
  reps: string;
}

/** A drop set's extra rows in kg, or null while any row is empty or invalid. */
export function parseDrops(
  drafts: readonly DropDraft[],
  unit: "kg" | "lbs",
): DropSegment[] | null {
  const drops: DropSegment[] = [];
  for (const draft of drafts) {
    const reps = parseReps(draft.reps);
    if (
      reps === null ||
      draft.weight.trim() === "" ||
      validateWeightInput(draft.weight, unit)
    )
      return null;
    drops.push({ weight: displayToKg(draft.weight, unit), reps });
  }
  return drops;
}

/**
 * Machine names used on other exercises, most widely used first. Logged sets
 * count too, so a brand from a replaced program is still offered.
 * @param shared - Names friends shared. Each counts as one more use.
 */
export function suggestMachineNames(
  program: Pick<WorkoutData, "days"> | null | undefined,
  records: Pick<WorkoutSession, "setTimings">[] | null | undefined,
  current: string[],
  query: string,
  shared: string[] = [],
): string[] {
  const uses: [exercise: string, machine: string][] = [];
  for (const day of program?.days ?? [])
    for (const split of Object.values(day.split ?? {}))
      for (const ex of split.exercises ?? [])
        for (const machine of ex.machines ?? []) uses.push([ex.name, machine]);
  for (const session of records ?? [])
    for (const set of session.setTimings ?? [])
      if (set.machineName) uses.push([set.exerciseName ?? "", set.machineName]);
  for (const machine of shared) uses.push(["(shared)", machine]);

  const taken = new Set(current.map((m) => m.trim().toLowerCase()));
  const needle = query.trim().toLowerCase();
  const byKey = new Map<string, { exercises: Set<string>; spellings: Map<string, number> }>();
  for (const [exercise, raw] of uses) {
    const machine = raw.trim();
    const key = machine.toLowerCase();
    if (!key || taken.has(key) || !key.includes(needle)) continue;
    const entry = byKey.get(key) ?? { exercises: new Set(), spellings: new Map() };
    entry.exercises.add(exercise.toLowerCase());
    entry.spellings.set(machine, (entry.spellings.get(machine) ?? 0) + 1);
    byKey.set(key, entry);
  }
  return [...byKey.values()]
    .map(({ exercises, spellings }) => ({
      uses: exercises.size,
      name: [...spellings].sort((a, b) => b[1] - a[1])[0][0],
    }))
    .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
    .map((s) => s.name);
}

export const EMPTY_WORKOUT_TITLE = "Empty workout";

type EmptyStateInfo = {
  title: string;
  text: string;
  actionLabel?: string;
  actionTab?: "Home" | "Plan";
};

export function getEmptyStateInfo(
  workoutData: unknown,
  selectedSplit: string | null,
  dayWorkout: unknown,
  currentDay: number,
  traineeName?: string,
): EmptyStateInfo | null {
  if (traineeName) {
    if (!workoutData)
      return {
        title: "No workout plan",
        text: `${traineeName} hasn't set up a workout program yet.`,
      };
    if (!selectedSplit)
      return {
        title: "No split selected",
        text: `${traineeName} hasn't picked a split yet.`,
      };
    if (!dayWorkout)
      return {
        title: "No workout for this day",
        text: `${selectedSplit} has no exercises scheduled for Day ${currentDay}.`,
      };
    return null;
  }
  if (!workoutData) {
    return {
      title: "No workout plan",
      text: "Upload a workout file to get started.",
      actionLabel: "Go to Plan",
      actionTab: "Plan",
    };
  }
  if (!selectedSplit) {
    return {
      title: "No split selected",
      text: "Pick a split to see the exercises for each day.",
      actionLabel: "Go to Plan",
      actionTab: "Plan",
    };
  }
  if (!dayWorkout) {
    return {
      title: "No workout for this day",
      text: `${selectedSplit} has no exercises scheduled for Day ${currentDay}`,
      actionLabel: "Edit this split",
      actionTab: "Plan",
    };
  }
  return null;
}

// Dark palettes define accent/success as light foreground colors meant to sit
// *on* a dark background, so painting the whole day-overview group with one
// glares. Darkening keeps each state distinguishable without the glow.
const DARK_TINT_AMOUNT = 0.55;

export function getDayOverviewTint(
  colors: ThemeColors,
  isCurrentDayLocked: boolean,
  setsCompleteAndUnlocked: boolean,
): string {
  let base = colors.accent;
  if (isCurrentDayLocked) base = colors.textSecondary;
  else if (setsCompleteAndUnlocked) base = colors.success;
  return isDarkColor(colors.background) ? darken(base, DARK_TINT_AMOUNT) : base;
}

/** Text/foreground color that remains legible on getDayOverviewTint's fill. */
export function getDayOverviewTextColor(colors: ThemeColors): string {
  return isDarkColor(colors.background) ? colors.textPrimary : colors.surface;
}

export function computeProgressPercentage(
  completedSetsCount: number,
  totalSetsCount: number,
): number {
  return totalSetsCount > 0 ? (completedSetsCount / totalSetsCount) * 100 : 0;
}

export function getAddingSetsSubtitle(
  addingSetsExercise: Record<string, unknown> | null,
): string | undefined {
  if (!addingSetsExercise) return undefined;
  const exercise = addingSetsExercise.exercise as { name?: string } | undefined;
  if (!exercise?.name) return undefined;
  return `Adding sets to: ${exercise.name}`;
}

export function isAssistedExercise(name: string): boolean {
  return name.toLowerCase().includes("assisted");
}

export function checkIsSelectedSetAssisted(
  selectedSet: { exerciseIndex: number; setIndex: number } | null,
  dayWorkout: { exercises: Exercise[] } | null,
): boolean {
  if (!selectedSet || !dayWorkout) return false;
  const exercise = dayWorkout.exercises[selectedSet.exerciseIndex];
  return !!exercise && isAssistedExercise(exercise.name);
}

type HistoryWorkoutData = {
  days: Array<{
    dayNumber: number;
    split: Record<string, { exercises?: Array<{ name: string }> }>;
  }>;
};

export type PerformanceEntry = {
  date: Date;
  weight: number;
  reps: number;
  oneRepMax: number;
  note: string;
  isWarmup: boolean;
};

function toPerformanceEntry(
  completedAt: string | number | Date | undefined,
  weight: number | undefined,
  reps: number | undefined,
  note: string | undefined,
  isWarmup: boolean | undefined,
): PerformanceEntry {
  const w = weight ?? 0;
  const r = reps ?? 0;
  return {
    date: new Date(completedAt ?? Date.now()),
    weight: Number.isFinite(w) ? w : 0,
    reps: Number.isFinite(r) ? r : 0,
    oneRepMax: estimateOneRepMax(w, r),
    note: note || "",
    isWarmup: Boolean(isWarmup),
  };
}

type StoredSets = Record<
  string,
  {
    weight?: number;
    reps?: number;
    completedAt?: string;
    note?: string;
    isWarmup?: boolean;
    machineName?: string;
  }
>;

// A null filter means "every machine counts". A string keeps only the sets
// recorded on that machine. Sets logged before machines were tracked carry
// none, so they stay with whichever machine the exercise is set to now.
export type MachineFilter = string | null;

const matchesMachine = (
  recorded: string | undefined,
  filter: MachineFilter,
): boolean => filter === null || !recorded || recorded === filter;

function collectSetsForExercise(
  sets: StoredSets | undefined,
  machine: MachineFilter,
): PerformanceEntry[] {
  if (!sets) return [];
  return Object.values(sets)
    .filter((s) => matchesMachine(s.machineName, machine))
    .map((s) =>
      toPerformanceEntry(s.completedAt, s.weight, s.reps, s.note, s.isWarmup),
    );
}

function getSetsForDayExercise(
  workoutData: HistoryWorkoutData | null | undefined,
  selectedSplit: string | null,
  completedDays: Record<string, Record<number, Record<string, unknown>>>,
  dayNumber: string,
  canonicalName: string,
  allExerciseNames: string[],
  machine: MachineFilter,
): PerformanceEntry[] {
  const day = workoutData?.days.find(
    (d) => d.dayNumber === Number.parseInt(dayNumber, 10),
  );
  const pw = day && selectedSplit ? day.split[selectedSplit] : null;
  if (!pw?.exercises) return [];

  const entries: PerformanceEntry[] = [];
  pw.exercises.forEach((ex, exerciseIndex) => {
    if (
      getCanonicalName(ex.name, allExerciseNames).toLowerCase() !==
      canonicalName.toLowerCase()
    )
      return;
    const sets = completedDays[dayNumber]?.[exerciseIndex] as
      | StoredSets
      | undefined;
    entries.push(...collectSetsForExercise(sets, machine));
  });
  return entries;
}

export function getLocalHistoryEntries(
  completedDays: Record<string, Record<number, Record<string, unknown>>>,
  workoutData: HistoryWorkoutData | null | undefined,
  selectedSplit: string | null,
  canonicalName: string,
  allExerciseNames: string[],
  machine: MachineFilter = null,
): PerformanceEntry[] {
  return Object.keys(completedDays).flatMap((dayNumber) =>
    getSetsForDayExercise(
      workoutData,
      selectedSplit,
      completedDays,
      dayNumber,
      canonicalName,
      allExerciseNames,
      machine,
    ),
  );
}

function collectSessionTimings(
  session: WorkoutSession,
  exerciseName: string,
  canonicalName: string,
  allExerciseNames: string[],
  machine: MachineFilter,
): PerformanceEntry[] {
  if (!session?.setTimings) return [];
  return session.setTimings
    .filter((t) => {
      const timingName = t.exerciseName || exerciseName || "";
      return (
        getCanonicalName(timingName, allExerciseNames).toLowerCase() ===
          canonicalName.toLowerCase() && matchesMachine(t.machineName, machine)
      );
    })
    .map((t) =>
      toPerformanceEntry(
        t.endTime ?? session.endTime ?? session.startTime,
        t.weight,
        t.reps,
        t.note,
        t.isWarmup,
      ),
    );
}

export async function getServerHistoryEntries(
  fetchSessionHistory: (
    limit: number,
    flag: boolean,
  ) => Promise<WorkoutSession[]>,
  exerciseName: string,
  canonicalName: string,
  allExerciseNames: string[],
  machine: MachineFilter = null,
  fetchRecordSessions?: () => Promise<WorkoutSession[] | null>,
): Promise<PerformanceEntry[] | null> {
  try {
    const [window, records] = await Promise.all([
      fetchSessionHistory(50, true),
      fetchRecordSessions?.() ?? null,
    ]);
    // Without the records, a lift below an old best looks like a new one.
    if (fetchRecordSessions && records === null) return null;
    const sessions = [
      ...(window ?? []),
      ...recordSessionsOutside(window ?? [], records),
    ];
    if (!sessions.length) return [];
    return sessions.flatMap((session) =>
      collectSessionTimings(
        session,
        exerciseName,
        canonicalName,
        allExerciseNames,
        machine,
      ),
    );
  } catch (err) {
    console.warn(
      "Failed to fetch server session history for performance:",
      err,
    );
    metric.count("workout.session_history_fetch_failed");
    log.warn("workout.session_history_fetch_failed");
    return null;
  }
}

/**
 * Last and best non-warm-up entries from before today.
 *
 * @param assisted - The weight is machine assistance, so the best is the least of it.
 */
export function pickBestPerformanceSummary(
  history: PerformanceEntry[],
  assisted = false,
): {
  last: PerformanceEntry;
  best: PerformanceEntry;
  totalAttempts: number;
} | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const prev = history.filter((e) => e.date < today && !e.isWarmup);
  if (!prev.length) return null;

  prev.sort((a, b) => b.date.getTime() - a.date.getTime());
  const last = prev[0];
  // Reps break the tie so bodyweight movements, whose estimated 1RM is always
  // 0, still have a usable best.
  const best = prev.reduce((b, c) => {
    if (assisted)
      return c.weight < b.weight || (c.weight === b.weight && c.reps > b.reps)
        ? c
        : b;
    return c.oneRepMax > b.oneRepMax ||
      (c.oneRepMax === b.oneRepMax && c.reps > b.reps)
      ? c
      : b;
  }, prev[0]);
  return { last, best, totalAttempts: prev.length };
}

function getPartnerExerciseLabel(progress: PartnerProgress): string {
  if (progress.exerciseName) return progress.exerciseName;
  if (progress.exerciseIndex != null) return `Ex ${progress.exerciseIndex + 1}`;
  return "—";
}

export function getPartnerStatusText(
  isPartnerReady: boolean,
  partnerProgress: PartnerProgress | null,
): string {
  if (isPartnerReady) return "Ready for next set";
  if (!partnerProgress) return "Waiting…";
  const setLabel =
    partnerProgress.setIndex == null
      ? "—"
      : `Set ${partnerProgress.setIndex + 1}`;
  return `${getPartnerExerciseLabel(partnerProgress)}, ${setLabel}`;
}

/** Smallest plate pair on a standard barbell, and the step every gym has. */
export const PROGRESSION_STEP_KG = 2.5;

/** The same step in a lbs gym, where 2.5 kg would land between plates. */
export const PROGRESSION_STEP_LBS = 5;

export const progressionStepKg = (unit: WeightUnit): number =>
  unit === "lbs" ? PROGRESSION_STEP_LBS * LBS_TO_KG : PROGRESSION_STEP_KG;

/** Upper bound of a rep target written as "10" or "8-12", null when unusable. */
export function targetRepCeiling(reps: string | undefined): number | null {
  const numbers = (reps ?? "").match(/\d+/g);
  if (!numbers?.length) return null;
  const top = Math.max(...numbers.map(Number));
  return top > 0 ? top : null;
}

export type ProgressionSuggestion = {
  weightKg: number;
  reps: number;
  direction: "up" | "down" | "same";
  reason: string;
};

/**
 * Next-set load from the previous set of the same exercise. 0 RIR means the
 * set was a grinder, so back off. Hitting the top of the rep target with reps
 * still in reserve means add a step.
 */
export function suggestNextSetLoad(
  last: { weight: number; reps: number; rir?: number },
  targetReps: string | undefined,
  step: number = PROGRESSION_STEP_KG,
): ProgressionSuggestion | null {
  if (!(last.weight > 0 && last.reps > 0)) return null;

  const { rir } = last;
  if (rir !== undefined && rir <= 0) {
    const weightKg = Math.max(step, last.weight - step);
    if (weightKg >= last.weight) return null;
    return {
      weightKg,
      reps: last.reps,
      direction: "down",
      reason: "Last set was 0 RIR",
    };
  }

  const ceiling = targetRepCeiling(targetReps);
  if (
    ceiling !== null &&
    last.reps >= ceiling &&
    (rir === undefined || rir >= 2)
  )
    return {
      weightKg: last.weight + step,
      reps: ceiling,
      direction: "up",
      reason: `Hit ${ceiling} reps last set`,
    };

  if (ceiling === null && rir !== undefined && rir >= 3)
    return {
      weightKg: last.weight + step,
      reps: last.reps,
      direction: "up",
      reason: `Last set was ${rir} RIR`,
    };

  return null;
}

export function repsInReserveLabel(rir: number): string {
  if (rir === 0) return "0 RIR, couldn't have done another rep";
  return `${rir} RIR, ${rir} more ${rir === 1 ? "rep" : "reps"} left in the tank`;
}

export interface ExerciseMuscles {
  primary: string[];
  secondary: string[];
}

// The bundled database spells muscles in lower case ("middle back"), but plans
// use the capitalised canonical groups.
const titleCase = (text: string): string =>
  text.replace(/\b\w/g, (c) => c.toUpperCase());

/** Muscles for an exercise name: the plan's own entry takes precedence over the bundled database. */
export function resolveExerciseMuscles(
  name: string,
  planExercises: readonly Exercise[],
): ExerciseMuscles | null {
  const key = normalizeExerciseName(name);
  if (!key) return null;
  const planned = planExercises.find(
    (e) =>
      normalizeExerciseName(e.name ?? "") === key && e.primaryMuscles?.length,
  );
  if (planned) {
    return {
      primary: planned.primaryMuscles ?? [],
      secondary: planned.secondaryMuscles ?? [],
    };
  }
  const match = matchExercise(name);
  if (match.status !== "confident") return null;
  const { primaryMuscles, secondaryMuscles } = match.candidates[0].exercise;
  return {
    primary: primaryMuscles.map(titleCase),
    secondary: secondaryMuscles.map(titleCase),
  };
}

/** Bundled-database muscle names, in the order a lifter scans for them. */
export const BROWSE_MUSCLES = [
  "chest",
  "lats",
  "middle back",
  "lower back",
  "shoulders",
  "traps",
  "biceps",
  "triceps",
  "forearms",
  "quadriceps",
  "hamstrings",
  "glutes",
  "calves",
  "abdominals",
  "adductors",
  "abductors",
  "neck",
] as const;

export const muscleDisplayName = titleCase;

/**
 * Exercises that target any of `muscles`: the plan's own first, then the bundled
 * database. Stretches are left out, since they can't be logged as sets.
 */
export function exercisesForMuscle(
  muscles: string | readonly string[],
  planExercises: readonly Exercise[],
): { name: string; meta?: string }[] {
  const targets = [muscles].flat().map(normalizeExerciseName);
  const seen = new Set<string>();
  const unique = <T extends { name: string }>(item: T): boolean => {
    const key = normalizeExerciseName(item.name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const fromPlan = planExercises
    .filter((e) =>
      (e.primaryMuscles ?? []).some((m) =>
        targets.includes(normalizeExerciseName(m)),
      ),
    )
    .map((e) => ({ name: e.name.trim(), meta: "In your plan" }));
  const fromDb = filterExercises({ include: targets, limit: Infinity })
    .filter((e) => e.category !== "stretching")
    .map((e) => ({ name: e.name, meta: e.equipment ?? undefined }));
  return [...fromPlan, ...fromDb].filter(unique);
}

/** Exercises that share a primary muscle with `name`, those with the most logged sets first. */
export function similarExercises(
  name: string,
  primaryMuscles: readonly string[],
  planExercises: readonly Exercise[],
  sessions: readonly WorkoutSession[],
): { name: string; meta?: string }[] {
  // Plans say "Quads" where the database says "quadriceps", so both spellings count.
  const musclesOf = (exercise: string, labels: readonly string[] = []) => [
    ...labels,
    ...(targetMusclesOf(labels) ??
      targetMusclesOf(resolveExerciseMuscles(exercise, [])?.primary) ??
      []),
  ];
  const logged = new Map<
    string,
    { name: string; sets: number; primaryMuscles?: string[] }
  >();
  for (const set of sessions.flatMap((s) => s.setTimings ?? [])) {
    const setName = set.exerciseName?.trim();
    if (!setName) continue;
    const key = normalizeExerciseName(setName);
    const entry = logged.get(key);
    if (entry) entry.sets += 1;
    else
      logged.set(key, {
        name: setName,
        sets: 1,
        primaryMuscles: set.exercisePrimaryMuscles,
      });
  }

  const targets = musclesOf(name, primaryMuscles).map(normalizeExerciseName);
  const known = exercisesForMuscle(
    targets,
    planExercises.map((e) => ({
      ...e,
      primaryMuscles: musclesOf(e.name, e.primaryMuscles),
    })),
  );
  const knownKeys = new Set(known.map((e) => normalizeExerciseName(e.name)));
  const custom = [...logged]
    .filter(
      ([key, e]) =>
        !knownKeys.has(key) &&
        musclesOf(e.name, e.primaryMuscles).some((m) =>
          targets.includes(normalizeExerciseName(m)),
        ),
    )
    .map(([, e]) => ({ name: e.name }));

  const setsOf = (e: { name: string }) =>
    logged.get(normalizeExerciseName(e.name))?.sets ?? 0;
  return [...known, ...custom]
    .filter((e) => normalizeExerciseName(e.name) !== normalizeExerciseName(name))
    .sort((a, b) => setsOf(b) - setsOf(a));
}

export type WeightUnit = "kg" | "lbs";
export type ExerciseUnitMap = Record<string, WeightUnit>;

export function resolveExerciseUnit(
  units: ExerciseUnitMap,
  exerciseName: string | undefined,
  fallback: WeightUnit,
): WeightUnit {
  const key = exerciseName ? normalizeExerciseName(exerciseName) : "";
  return (key && units[key]) || fallback;
}

/** Seconds from "90" or "1:30", or null when the text is neither. */
export function parseRestDuration(value: string): number | null {
  const trimmed = value.trim();
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(trimmed);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}
