import {
  getDayExerciseList,
  type ProgramDayLike,
} from "@shared/components/ProgramDayCardBase";
import type { WorkoutData } from "@shared/types";

interface VisibleDay<Day> {
  day: Day;
  dayIdx: number;
  displayNumber: number;
}

/**
 * A split's days are appended to the shared day list, so its first day can sit
 * at dayNumber 8. Within a selected split the days are renumbered from 1 so the
 * program reads as that split's own program, and the untouched `dayNumber` remains
 * the identifier used for sessions and completion state.
 */
export function visibleDaysForSplit<Day extends ProgramDayLike>(
  days: readonly Day[],
  split: string | null,
): VisibleDay<Day>[] {
  return days
    .map((day, dayIdx) => ({ day, dayIdx }))
    .filter(({ day }) => {
      if (!split) return true;
      const exerciseCount = day.exercises?.length ?? 0;
      return exerciseCount === 0 || getDayExerciseList(day, split).length > 0;
    })
    .map(({ day, dayIdx }, position) => ({
      day,
      dayIdx,
      displayNumber: split ? position + 1 : (day.dayNumber ?? position + 1),
    }));
}

/** The number shown for a stored day: its place in the split, or the stored number when the split doesn't have it. */
export function displayDayNumber(
  days: readonly ProgramDayLike[],
  split: string | null,
  dayNumber: number,
): number {
  return (
    visibleDaysForSplit(days, split).find(({ day }) => day.dayNumber === dayNumber)?.displayNumber ??
    dayNumber
  );
}

/**
 * The split a trainee last trained, or the program's first split when their
 * program no longer has it (a session can be logged under any split name).
 */
export function traineeSplit(
  data: WorkoutData | null,
  lastSessionSplit: string | null | undefined,
): string | null {
  const splits = [
    ...(data?.split ?? []),
    ...(data?.days ?? []).flatMap((d) => Object.keys(d.split ?? {})),
  ];
  if (lastSessionSplit && splits.includes(lastSessionSplit)) return lastSessionSplit;
  return splits[0] ?? null;
}
