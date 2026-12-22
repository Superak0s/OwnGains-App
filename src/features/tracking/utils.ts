import type { MenstrualEntry } from "./services/types";
import type { SorenessEntry, SorenessFollowUp } from "./types/muscleRecovery";
import type { BodyFatEntryWithFields } from "./types";
import { backdatedToIso, toDateString, formatDate, parseDate, daysSinceLocal, parseDecimal } from "@utils/format";
import type { ChartPoint } from "@shared/components/chart/chartMath";

export function recoveryTimeLabel(days: number): string {
  const rounded = Math.round(days);
  if (rounded < 1) return "under a day";
  if (rounded === 1) return "1 day";
  return `${rounded} days`;
}

export function isoToLocalDateStr(isoStr: string | null | undefined): string {
  if (!isoStr) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr;
  const day = toDateString(isoStr);
  return day === "—" ? "" : day;
}

export function formatDateLabel(isoStr: string | null | undefined): string {
  const date = parseDate(isoStr);
  return date ? formatDate(date) : "Unknown date";
}

export function monthLabel(isoStr: string | null | undefined): string {
  const date = parseDate(isoStr);
  return date
    ? date.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    : "Unknown date";
}

export function dayLabel(
  isoStr: string | null | undefined,
  now: Date = new Date(),
): string {
  const date = parseDate(isoStr);
  if (!date) return "Unknown date";
  const days = daysSinceLocal(date, now);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** Change vs the previous reading. Colored like the weight trend: a rise reads as a warning. */
export function signedTrend(
  diff: number,
  colors: { readonly textMuted: string; readonly error: string; readonly success: string },
): { text: string; tone: string } {
  if (Math.abs(diff) < 0.05) return { text: "→ 0.0", tone: colors.textMuted };
  return diff > 0
    ? { text: `↗ +${diff.toFixed(1)}`, tone: colors.error }
    : { text: `↘ ${diff.toFixed(1)}`, tone: colors.success };
}

export function buildLocalISOForDate(date: Date, timeStr = "09:00"): string {
  return backdatedToIso(toDateString(date), timeStr);
}

const MONTHS_TO_PREDICT = 12;

// cycleEnd is the last day of the period, so the duration counts both ends.
// cycleStart is a local-time ISO stamp and cycleEnd a bare date, so both are
// compared as local calendar days.
export function getCycleDuration(entry: MenstrualEntry, fallback: number = 5): number {
  const start = Date.parse(isoToLocalDateStr(entry.cycleStart));
  const end = Date.parse(isoToLocalDateStr(entry.cycleEnd));
  if (Number.isNaN(start) || Number.isNaN(end)) return fallback;
  const days = Math.round((end - start) / 86400000) + 1;
  return days > 0 ? days : fallback;
}

type CyclePhaseInfo = {
  phase: "Menstrual" | "Follicular" | "Ovulation" | "Luteal";
  dayOfCycle: number;
  cycleLength: number;
  periodEnd: number;
  ovulationStart: number;
  ovulationEnd: number;
};

export function getCyclePhaseInfo(
  daysSinceStart: number,
  periodLengthDays: number,
  cycleLengthDays: number,
): CyclePhaseInfo {
  const cLen = cycleLengthDays > 0 ? cycleLengthDays : 28;
  const pLen = Math.min(periodLengthDays || 5, cLen - 1);
  const dayOfCycle = (daysSinceStart % cLen) + 1;
  const ovulationDay = Math.max(pLen + 1, cLen - 14);
  const ovulationStart = ovulationDay - 1;
  const ovulationEnd = ovulationDay + 1;

  let phase: CyclePhaseInfo["phase"] = "Luteal";
  if (dayOfCycle <= pLen) phase = "Menstrual";
  else if (dayOfCycle < ovulationStart) phase = "Follicular";
  else if (dayOfCycle <= ovulationEnd) phase = "Ovulation";

  return { phase, dayOfCycle, cycleLength: cLen, periodEnd: pLen, ovulationStart, ovulationEnd };
}

export function getCyclePhaseLabel(
  startIso: string | null,
  periodLengthDays: number,
  cycleLengthDays: number,
): string | null {
  const start = parseDate(startIso);
  if (!start) return null;

  const diffDays = daysSinceLocal(start);
  if (diffDays < 0) return null;

  return getCyclePhaseInfo(diffDays, periodLengthDays, cycleLengthDays).phase;
}

export function computeUpcomingPredictedDays(
  lastCycleStartIso: string | null,
  cycleLengthDays: number,
  periodLengthDays: number,
): Set<string> {
  const predicted = new Set<string>();
  const start = parseDate(lastCycleStartIso);
  if (!start) return predicted;

  const cLen = cycleLengthDays > 0 ? cycleLengthDays : 28;
  const pLen = periodLengthDays || 5;

  const daysToCover = MONTHS_TO_PREDICT * 30;
  const cyclesAhead = Math.max(1, Math.ceil(daysToCover / cLen));

  for (let i = 1; i <= cyclesAhead; i++) {
    const cycleStart = new Date(start);
    cycleStart.setDate(cycleStart.getDate() + cLen * i);
    for (let d = 0; d < pLen; d++) {
      const day = new Date(cycleStart);
      day.setDate(day.getDate() + d);
      predicted.add(toDateString(day));
    }
  }

  return predicted;
}

export function maskTimeInput(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function isValidTime(text: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(text);
  if (!match) return false;
  return Number(match[1]) < 24 && Number(match[2]) < 60;
}

export const toNumberOrUndefined = (value: string): number | undefined =>
  parseDecimal(value) ?? undefined;

export function toFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / 2.54);
  return {
    feet: Math.floor(totalInches / 12),
    inches: totalInches % 12,
  };
}

/**
 * Drops the oldest day from a page that hit its limit, since that day may be
 * cut off partway and would show a too-low total.
 */
export function dropPartialOldestDay<T extends { loggedAt: string }>(
  entries: T[],
  limit: number,
): T[] {
  if (entries.length < limit) return entries;
  const days = entries.map((e) => isoToLocalDateStr(e.loggedAt));
  const oldest = days.reduce((min, d) => (d < min ? d : min));
  const kept = entries.filter((_, i) => days[i] !== oldest);
  return kept.length > 0 ? kept : entries;
}

export const hasTapeMeasurements = (entry: BodyFatEntryWithFields): boolean =>
  entry.measurements?.waist != null || entry.waistCm != null;

export interface TrendPoint {
  at: string | null | undefined;
  value: number;
}

export function toTrendPoints(points: TrendPoint[]): ChartPoint[] {
  return points
    .map((p) => ({ date: parseDate(p.at), value: p.value }))
    .filter((p): p is ChartPoint => p.date !== null && Number.isFinite(p.value))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** One point per calendar day from the first entry (at least a week back) to today, empty days as 0. */
export function toDailyTotalPoints(
  points: TrendPoint[],
  today: Date = new Date(),
): ChartPoint[] {
  const totals = new Map<string, number>();
  for (const p of points) {
    const day = isoToLocalDateStr(p.at);
    if (day && Number.isFinite(p.value)) totals.set(day, (totals.get(day) ?? 0) + p.value);
  }
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
  const first = [...totals.keys()].sort()[0];
  if (first) {
    const [y, m, d] = first.split("-").map(Number);
    const firstDay = new Date(y, m - 1, d);
    if (firstDay < start) start.setTime(firstDay.getTime());
  }
  const result: ChartPoint[] = [];
  for (const d = new Date(start); toDateString(d) <= toDateString(today); d.setDate(d.getDate() + 1)) {
    result.push({ date: new Date(d), value: totals.get(toDateString(d)) ?? 0 });
  }
  return result;
}

/** Days between consecutive cycle starts, oldest cycle first. */
export function cycleLengthPoints(entries: MenstrualEntry[]): TrendPoint[] {
  const starts = entries
    .map((e) => parseDate(e.cycleStart))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());
  return starts.slice(1).map((start, i) => ({
    at: start.toISOString(),
    value: Math.round((start.getTime() - starts[i].getTime()) / 86_400_000),
  }));
}

export const formatRange = (min: number, max: number): string | undefined => {
  const low = min.toFixed(0);
  const high = max.toFixed(0);
  return low === high ? undefined : `${low}-${high}`;
};

export const followUpStatus = (
  previous: number,
  intensity: number,
): SorenessFollowUp["status"] => {
  if (intensity === 0) return "recovered";
  return intensity < previous ? "better" : "still_sore";
};

/** A sore muscle is due a check-in once per day, starting the day after it was logged or last updated. */
export const needsFollowUp = (
  entry: SorenessEntry,
  today: Date = new Date(),
): boolean =>
  entry.status !== "recovered" &&
  isoToLocalDateStr(entry.updatedAt) < toDateString(today);
