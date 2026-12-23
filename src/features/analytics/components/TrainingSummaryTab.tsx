import { useEffect, useMemo, useState } from "react";
import {
  View,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { ExercisePictureRow } from "@shared/components/ExercisePicture";
import { FillBar } from "@shared/components/FillBar";
import ModalSheet from "@shared/components/ModalSheet";
import {
  Chip,
  EmptyState,
  Note,
  radius,
  Row,
  SectionLabel,
  space,
} from "@shared/components/ui";
import UniversalCalendar from "@shared/components/UniversalCalendar";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type { WorkoutData, FullSessionWithGroups } from "@shared/types";
import type { CompletedDays } from "../types";
import { Value } from "./Stats";
import { loadFromStorage, STORAGE_KEYS } from "@shared/services/storage";
import {
  buildTrainingSetEntries,
  getPeriodDateRange,
  aggregateTrainingSummary,
  getUndertrainedMuscleGroups,
  type SummaryPeriod,
  type DateRange,
  type UndertrainedCalculationMode,
} from "../utils/trainingSummary";
import { muscleLabel as formatMuscleLabel } from "@utils/exerciseDb";
import { toDateString } from "@utils/format";

type Session = Pick<
  FullSessionWithGroups,
  "dayNumber" | "startTime" | "setTimings"
>;

const PERIOD_OPTIONS: { key: SummaryPeriod; label: string }[] = [
  { key: "quarter", label: "Last 90 days" },
  { key: "month", label: "Last 30 days" },
  { key: "week", label: "This week" },
  { key: "custom", label: "Custom" },
];

interface Props {
  readonly sessions?: Session[];
  readonly workoutData?: WorkoutData | null;
  readonly selectedSplit?: string | null;
  readonly completedDays?: CompletedDays;
  readonly isLoading?: boolean;
  readonly error?: string | null;
  readonly userId?: string | number | null;
}

export default function TrainingSummaryTab({
  sessions = [],
  workoutData = null,
  selectedSplit = null,
  completedDays = {},
  isLoading = false,
  error = null,
  userId = null,
}: Readonly<Props>) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriod>("quarter");
  const [summaryCustomRange, setSummaryCustomRange] =
    useState<DateRange | null>(null);
  const [showSummaryRangePicker, setShowSummaryRangePicker] = useState(false);
  const [pendingRangeStart, setPendingRangeStart] = useState<Date | null>(null);
  const [calculationMode, setCalculationMode] = useState<UndertrainedCalculationMode>("days_done");

  useEffect(() => {
    (async () => {
      const mode = await loadFromStorage<string>(
        STORAGE_KEYS.UNDERTRAINED_CALCULATION_MODE,
        userId == null ? null : String(userId),
        false,
      );
      if (mode) setCalculationMode(mode as UndertrainedCalculationMode);
    })();
  }, [userId]);

  const allSetEntries = useMemo(
    () =>
      buildTrainingSetEntries(
        sessions,
        workoutData,
        selectedSplit,
        completedDays,
      ),
    [sessions, workoutData, selectedSplit, completedDays],
  );

  const trainedDays = useMemo(
    () => new Set(allSetEntries.map((entry) => toDateString(entry.date))),
    [allSetEntries],
  );

  const today = toDateString(new Date());
  const summaryRange = useMemo(
    () => getPeriodDateRange(summaryPeriod, summaryCustomRange),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- today moves the range forward after midnight
    [summaryPeriod, summaryCustomRange, today],
  );

  const getRangeDecoration = (date: Date) => {
    const day = toDateString(date);
    if (pendingRangeStart) {
      return day === toDateString(pendingRangeStart)
        ? { backgroundColor: colors.accent, textColor: colors.textOnAccent }
        : null;
    }
    if (summaryPeriod !== "custom" || !summaryCustomRange) return null;
    const { start, end } = summaryRange;
    if (date < start || date > end) return null;
    const isEdge =
      day === toDateString(start) || day === toDateString(end);
    return isEdge
      ? { backgroundColor: colors.accent, textColor: colors.textOnAccent }
      : { backgroundColor: colors.accentLight };
  };

  const trainingSummary = useMemo(
    () => aggregateTrainingSummary(allSetEntries, summaryRange),
    [allSetEntries, summaryRange],
  );

  const undertrainedGroups = useMemo(
    () =>
      getUndertrainedMuscleGroups(
        allSetEntries,
        workoutData,
        selectedSplit,
        new Date(),
        calculationMode,
      ),
    [allSetEntries, workoutData, selectedSplit, calculationMode],
  );
  const topUndertrained = undertrainedGroups[0] ?? null;

  const handleSummaryRangeDatePress = (date: Date) => {
    if (!pendingRangeStart) {
      setPendingRangeStart(date);
      return;
    }
    setSummaryCustomRange({ start: pendingRangeStart, end: date });
    setPendingRangeStart(null);
    setShowSummaryRangePicker(false);
    setSummaryPeriod("custom");
  };

  if (isLoading) {
    return (
      <View style={styles.emptyContainer}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>Loading sessions...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <EmptyState
        title="Something went wrong"
        text={error}
        style={styles.emptyContainer}
      />
    );
  }

  const maxMuscleSets = trainingSummary.primaryMuscles[0]?.sets ?? 0;
  const shownExercises = trainingSummary.exercises.slice(0, 15);

  return (
    <View style={styles.container}>
      {topUndertrained && (
        <View style={styles.undertrained}>
          <Text style={styles.undertrainedTitle}>
            {topUndertrained.primaryMuscle} is behind this week
          </Text>
          <Text style={styles.undertrainedSubtitle}>
            {Math.round(topUndertrained.deltaFromAvg)} points below average:{" "}
            {topUndertrained.actualSets} of {topUndertrained.targetSets} planned
            sets
          </Text>
        </View>
      )}

      <View style={styles.periodRow}>
        {PERIOD_OPTIONS.map((option) => (
          <Chip
            key={option.key}
            label={option.label}
            selected={summaryPeriod === option.key}
            onPress={() => {
              if (option.key === "custom") {
                setPendingRangeStart(null);
                setShowSummaryRangePicker(true);
                return;
              }
              setSummaryPeriod(option.key);
            }}
          />
        ))}
      </View>

      {trainingSummary.primaryMuscles.length === 0 ? (
        <Note>No sets logged in this period yet.</Note>
      ) : (
        <>
          <View style={styles.card}>
            <SectionLabel>By muscle group</SectionLabel>
            {trainingSummary.primaryMuscles.map((row) => (
              <View key={row.primaryMuscle} style={styles.muscleRow}>
                <Text style={styles.muscleName} numberOfLines={2}>
                  {row.primaryMuscle}
                </Text>
                <FillBar
                  percentage={
                    maxMuscleSets > 0 ? (row.sets / maxMuscleSets) * 100 : 0
                  }
                  color={colors.accent}
                  styles={{
                    track: styles.muscleTrack,
                    fill: styles.muscleFill,
                  }}
                />
                <Figure style={styles.muscleSets}>{row.sets}</Figure>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <SectionLabel>By exercise</SectionLabel>
            {shownExercises.map((row, i) => (
              <ExercisePictureRow key={row.exerciseName} name={row.exerciseName}>
                <Row
                  title={row.exerciseName}
                  meta={formatMuscleLabel(
                    row.primaryMuscles,
                    row.secondaryMuscles,
                  )}
                  last={i === shownExercises.length - 1}
                  right={<Value text={`${row.sets} sets`} />}
                />
              </ExercisePictureRow>
            ))}
            {trainingSummary.exercises.length > 15 && (
              <Note>+{trainingSummary.exercises.length - 15} more</Note>
            )}
          </View>
        </>
      )}

      <ModalSheet
        visible={showSummaryRangePicker}
        onClose={() => {
          setShowSummaryRangePicker(false);
          setPendingRangeStart(null);
        }}
        title={pendingRangeStart ? "Select end date" : "Select start date"}
        showCancelButton={false}
        showConfirmButton={false}
      >
        <UniversalCalendar
          hasDataOnDate={(date) => trainedDays.has(toDateString(date))}
          getDayDecoration={getRangeDecoration}
          onDatePress={handleSummaryRangeDatePress}
          initialView="month"
          legendText="Tap a start date, then an end date"
        />
      </ModalSheet>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, paddingBottom: 20 },
    undertrained: { gap: space.xs, marginBottom: space.lg },
    undertrainedTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.warning,
    },
    undertrainedSubtitle: { fontSize: 14, color: colors.textSecondary },
    periodRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: space.sm,
      marginBottom: space.lg,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: space.lg,
      marginBottom: space.md,
    },
    muscleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      paddingVertical: 6,
    },
    muscleName: { width: 96, fontSize: 14, color: colors.textPrimary },
    muscleTrack: {
      flex: 1,
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.separator,
      overflow: "hidden",
    },
    muscleFill: { height: "100%", borderRadius: radius.pill },
    muscleSets: {
      minWidth: 28,
      textAlign: "right",
      fontSize: 16,
      color: colors.textPrimary,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 40,
    },
    loadingText: {
      marginTop: space.md,
      fontSize: 16,
      color: colors.textSecondary,
    },
  });
