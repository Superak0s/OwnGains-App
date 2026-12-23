import type { SplitDayDraft } from "../types";
import { musclesOf } from "./muscleFrequency";
import { DEFAULT_SETS } from "./splitDraft";

const BODY_PARTS: Record<string, string> = {
  chest: "Chest",
  shoulders: "Shoulders",
  triceps: "Triceps",
  lats: "Back",
  "middle back": "Back",
  "lower back": "Back",
  traps: "Back",
  biceps: "Biceps",
  forearms: "Forearms",
  quadriceps: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  adductors: "Adductors",
  abductors: "Abductors",
  abdominals: "Core",
  neck: "Neck",
};

const PUSH = ["Chest", "Shoulders", "Triceps"];
const PULL = ["Back", "Biceps", "Forearms"];
const LEGS = [
  "Quads",
  "Hamstrings",
  "Glutes",
  "Calves",
  "Adductors",
  "Abductors",
];
const DAY_KINDS: [title: string, parts: string[]][] = [
  ["Arms", ["Biceps", "Triceps", "Forearms"]],
  ["Push", PUSH],
  ["Pull", PULL],
  ["Legs", LEGS],
  ["Upper", [...PUSH, ...PULL]],
];

// Below 1, because rear delt work on a pull day is listed under shoulders.
const KIND_COVERAGE = 0.8;
const SECOND_PART_MIN_SHARE = 0.25;

/** Titles for a day from the sets each muscle gets: its main muscles, then the kind of day. */
export const suggestDayTitles = (
  exercises: SplitDayDraft["exercises"],
): string[] => {
  const setsByPart = new Map<string, number>();
  for (const exercise of exercises) {
    const sets =
      exercise.sets.trim() === "" ? DEFAULT_SETS : Number(exercise.sets) || 0;
    const { primary } = musclesOf({
      exerciseId: exercise.exerciseId,
      primaryMuscles: exercise.primaryMuscles,
    });
    for (const muscle of primary) {
      const part = BODY_PARTS[muscle];
      if (part && sets > 0)
        setsByPart.set(part, (setsByPart.get(part) ?? 0) + sets / primary.length);
    }
  }

  const ranked = [...setsByPart].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0) return [];
  const main = ranked
    .slice(0, 2)
    .filter(([, sets]) => sets >= ranked[0][1] * SECOND_PART_MIN_SHARE)
    .map(([part]) => part)
    .join(" & ");

  const setsIn = (parts: string[]) =>
    parts.reduce((sum, part) => sum + (setsByPart.get(part) ?? 0), 0);
  const total = setsIn([...PUSH, ...PULL, ...LEGS]);
  if (total === 0) return [main];
  const kind = DAY_KINDS.find(
    ([, parts]) => setsIn(parts) >= total * KIND_COVERAGE,
  );
  return [main, kind?.[0] ?? "Full Body"];
};
