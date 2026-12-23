import React, { useState, useEffect, useMemo } from "react";
import ScreenTitle from "@shared/components/ScreenTitle";
import {
  View,
  StyleSheet,
  ScrollView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
} from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { ExercisePictureRow } from "@shared/components/ExercisePicture";
import UniversalCalendar from "@shared/components/UniversalCalendar";
import ProgressChart, {
  type ChartMetric,
  type ChartPoint,
} from "@shared/components/ProgressChart";
import ModalSheet from "@shared/components/ModalSheet";
import { Icon } from "@shared/components/Icon";
import {
  EmptyState,
  Metric,
  Note,
  radius,
  Row,
  SectionLabel,
  space,
} from "@shared/components/ui";
import ScrollTabBar from "@shared/components/ScrollTabBar";
import TrainingSummaryTab from "./TrainingSummaryTab";
import { StatTable, Value } from "./Stats";
import {
  formatDate as formatDateUtil,
  formatClockTime,
  toDateString,
} from "@utils/format";
import { dayLabel } from "@utils/dayCarryOver";
import type {
  WorkoutData,
  FullSessionWithGroups,
  WidgetInstance,
} from "@shared/types";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";
import { useWidgets, useWidgetBoard } from "@shared/context/hooks/useWidgets";
import WidgetGallery from "@shared/components/widgets/WidgetGallery";
import WidgetEditButton from "@shared/components/widgets/WidgetEditButton";
import {
  WidgetPullHint,
  WidgetEditHeader,
} from "@shared/components/widgets/WidgetBoardChrome";
import WidgetsPanel from "@shared/components/widgets/WidgetsPanel";
import { embedInstance } from "@shared/components/widgets/embedWidget";
import {
  ANALYTICS_WIDGET_REGISTRY,
  DEFAULT_ANALYTICS_WIDGETS,
  fitsFocus,
  type AnalyticsWidgetType,
} from "../widgets";
import {
  WEEKLY_SET_TARGET,
  buildTrainingSetEntries,
  muscleCredit,
  weeklySetVolume,
} from "../utils/trainingSummary";
import type { CompletedDays, ExerciseHistoryEntry } from "../types";
import {
  buildAvailableExercises,
  buildExerciseHistory,
  buildProgressPoints,
  PROGRESS_METRICS,
  type PersonalRecord,
  type ProgressMetric,
  computeExerciseInsights,
  computeExerciseStats,
  dedupeHistory,
  exerciseBreakdown,
  workingSets,
} from "../utils/exerciseStats";
import { STORAGE_KEYS } from "@shared/services/storage";
import { useWorkoutPick } from "@shared/context/WorkoutContext";
import { KG_TO_LBS, kgToDisplay } from "@features/workout/utils";
import { DropChips } from "@shared/components/DropChips";
import {
  useExerciseSelection,
  setSelectedExercise,
  setSelectedMuscleGroup,
  hasAutoSelectedExercise,
  setAutoSelectedExercise,
} from "../utils/exerciseSelection";
import { SCREEN_PADDING } from "@shared/layout";

type FocusMode = "exercise" | "muscleGroup" | "training_summary";

const NO_SESSIONS: FullSessionWithGroups[] = [];

const FOCUS_MODE_TABS = [
  { key: "exercise", label: "Exercise" },
  { key: "muscleGroup", label: "Muscle group" },
  { key: "training_summary", label: "Training summary" },
];

const { width: screenWidth } = Dimensions.get("window");
// Extra horizontal padding a chart eats once it's nested inside a widget
// card (the card itself pads 14 on each side) on top of the outer content
// padding already subtracted from containerWidth.
const WIDGET_CARD_PADDING = 28;

const LONG_DATE: Intl.DateTimeFormatOptions = {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
};

type ProgressWidgetType = "weight_progress" | "reps_progress";

const PROGRESS_WIDGET_CONFIG: Record<
  ProgressWidgetType,
  {
    title: string;
    metric: ProgressMetric;
    emptyText: string;
  }
> = {
  weight_progress: {
    title: "Weight progress",
    metric: "weight",
    emptyText: "No data yet to chart weight progress.",
  },
  reps_progress: {
    title: "Reps progress",
    metric: "reps",
    emptyText: "No data yet to chart reps progress.",
  },
};

const METRIC_LABELS: Record<ProgressMetric, string> = {
  weight: "Average weight",
  heaviest: "Heaviest weight",
  oneRepMax: "Estimated 1RM",
  bestSetVolume: "Best set volume",
  sessionVolume: "Session volume",
  reps: "Average reps",
  totalReps: "Total reps",
};
const COUNT_METRICS = new Set<ProgressMetric>(["reps", "totalReps"]);

const fmt = (value?: number | null): string => {
  const n = Number.parseFloat(String(value ?? 0));
  if (!Number.isFinite(n)) return "0";
  return Number.parseFloat(n.toFixed(2)).toString();
};

const signedPercent = (value: number): string =>
  `${value > 0 ? "+" : ""}${fmt(value)}%`;

const restLabel = (seconds: number | null): string =>
  seconds === null
    ? "-"
    : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;

interface ExerciseAnalyticsProps {
  readonly sessions?: FullSessionWithGroups[];
  /** Older sessions trimmed to their record-setting sets, for the all-time records. */
  readonly recordSessions?: FullSessionWithGroups[];
  /** The records cover all history, not just `sessions`. */
  readonly recordsAllTime?: boolean;
  readonly workoutData?: WorkoutData | null;
  readonly selectedSplit?: string | null;
  readonly completedDays?: CompletedDays;
  readonly currentBodyWeight?: number | null;
  readonly onRefresh?: (() => void) | null;
  readonly refreshing?: boolean;
  readonly title?: string;
  readonly onTitlePress?: () => void;
  readonly isLoading?: boolean;
  readonly error?: string | null;
  /** Used to key widget layout persistence per-user, same as HomeScreen. */
  readonly userId?: string | number | null;
  /** Render just this one widget instead of the whole analytics board, for
   *  hosting an analytics widget on another screen's board. */
  readonly embedWidget?: AnalyticsWidgetType;
  /** The most sessions `sessions` can hold. Reaching it means older ones were cut off. */
  readonly historyLimit?: number | null;
}

export default function ExerciseAnalytics({
  sessions = [],
  recordSessions = NO_SESSIONS,
  recordsAllTime = false,
  workoutData = null,
  selectedSplit = null,
  completedDays = {},
  currentBodyWeight = null,
  onRefresh = null,
  refreshing = false,
  title = "Progress",
  onTitlePress,
  isLoading = false,
  error = null,
  userId = null,
  embedWidget,
  historyLimit = null,
}: Readonly<ExerciseAnalyticsProps>) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { weightUnit } = useWorkoutPick("weightUnit");
  const load = (kg?: number | null): string =>
    `${kgToDisplay(Number.parseFloat(fmt(kg)), weightUnit)}${weightUnit}`;
  const { exercise: selectedExercise, muscleGroup: selectedMuscleGroup } =
    useExerciseSelection();
  const [focusMode, setFocusMode] = useState<FocusMode>("exercise");
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showZeroSetExercises, setShowZeroSetExercises] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [showDateSets, setShowDateSets] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const {
    widgets,
    isLoaded: widgetsLoaded,
    availableToAdd,
    addWidget,
    removeWidget,
    cycleWidgetSize,
    customizeWidget,
    reorderWidgets,
  } = useWidgets<AnalyticsWidgetType>(userId == null ? null : String(userId), {
    registry: ANALYTICS_WIDGET_REGISTRY,
    defaults: DEFAULT_ANALYTICS_WIDGETS,
    storageKey: STORAGE_KEYS.ANALYTICS_WIDGETS,
  });

  // Two-finger pull brings up the "deploy" panel for adding widgets. To
  // rearrange, resize, or remove widgets already on the screen, open that
  // same panel and tap "Edit Widgets". It closes the panel and switches
  // this screen into edit mode. Disabled on training_summary since that tab
  // has no widgets of its own, so pulling there shouldn't pop the analytics
  // widget gallery over unrelated content. Add failures show no alert: this
  // component has no alert plumbing, so the gallery just remains open.
  const widgetBoard = useWidgetBoard(addWidget, {
    pullEnabled: focusMode !== "training_summary",
  });

  const isGroupFocus = focusMode === "muscleGroup";
  const selection = isGroupFocus ? selectedMuscleGroup : selectedExercise;
  const selectPrompt = isGroupFocus
    ? "Select a muscle group"
    : "Select an exercise";

  const historySources = useMemo(
    () => ({ sessions, workoutData, selectedSplit, completedDays }),
    [sessions, workoutData, selectedSplit, completedDays],
  );

  const availableExercises = useMemo(
    () => buildAvailableExercises(historySources),
    [historySources],
  );

  useEffect(() => {
    if (availableExercises.length === 0 || hasAutoSelectedExercise()) return;
    setAutoSelectedExercise(true);
    const firstWithData = availableExercises.find((e) => e.totalSets > 0);
    setSelectedExercise(firstWithData?.name ?? availableExercises[0].name);
  }, [availableExercises]);

  // Only a split change invalidates the auto-picked exercise. Re-running this
  // on every `sessions` refresh would clobber the user's own pick.
  useEffect(() => {
    setAutoSelectedExercise(false);
  }, [selectedSplit]);

  const exerciseData = useMemo((): ExerciseHistoryEntry[] | null => {
    if (!selection) return null;
    const history = buildExerciseHistory(historySources, {
      selection,
      isGroupFocus,
      currentBodyWeight,
    });
    return dedupeHistory(history);
  }, [historySources, selection, isGroupFocus, currentBodyWeight]);

  // Warm-up sets stay in `exerciseData` for the calendar/day breakdown, but
  // they would skew every average, max and trend below.
  const workingSetData = useMemo(
    () => (exerciseData ? workingSets(exerciseData) : null),
    [exerciseData],
  );

  const recordSetData = useMemo((): ExerciseHistoryEntry[] => {
    if (!selection || recordSessions.length === 0) return [];
    const history = buildExerciseHistory(
      {
        sessions: recordSessions,
        workoutData: null,
        selectedSplit: null,
        completedDays: {},
      },
      { selection, isGroupFocus, currentBodyWeight },
    );
    return workingSets(history);
  }, [recordSessions, selection, isGroupFocus, currentBodyWeight]);

  const insights = useMemo(
    () => computeExerciseInsights(workingSetData, recordSetData),
    [workingSetData, recordSetData],
  );
  const stats = useMemo(
    () => computeExerciseStats(workingSetData),
    [workingSetData],
  );
  const chartMetrics = useMemo<ChartMetric[]>(
    () =>
      PROGRESS_METRICS.map((key) => {
        const isCount = COUNT_METRICS.has(key);
        const factor = isCount || weightUnit === "kg" ? 1 : KG_TO_LBS;
        return {
          key,
          label: METRIC_LABELS[key],
          suffix: isCount ? "" : weightUnit,
          points: buildProgressPoints(workingSetData, key).map((p) => ({
            ...p,
            value: Math.round(p.value * factor * 10) / 10,
          })),
        };
      }),
    [workingSetData, weightUnit],
  );
  const metricsFirst = (first: ProgressMetric) => [
    ...chartMetrics.filter((m) => m.key === first),
    ...chartMetrics.filter((m) => m.key !== first),
  ];

  const trainingEntries = useMemo(
    () =>
      buildTrainingSetEntries(
        sessions,
        workoutData,
        selectedSplit,
        completedDays,
      ),
    [sessions, workoutData, selectedSplit, completedDays],
  );
  const weeklyVolume = useMemo(() => {
    if (!selection) return null;
    return weeklySetVolume(
      trainingEntries,
      isGroupFocus
        ? muscleCredit(selection)
        : (entry) => (entry.exerciseName === selection ? 1 : 0),
    );
  }, [trainingEntries, selection, isGroupFocus]);

  const groupExercises = useMemo(
    () => (isGroupFocus && exerciseData ? exerciseBreakdown(exerciseData) : []),
    [isGroupFocus, exerciseData],
  );

  const setDates = useMemo(
    () => new Set((exerciseData ?? []).map((set) => toDateString(set.date))),
    [exerciseData],
  );

  const getSetsForDate = (date: Date): ExerciseHistoryEntry[] =>
    exerciseData?.filter(
      (set) => toDateString(set.date) === toDateString(date),
    ) ?? [];

  const hasSetsOnDate = (date: Date): boolean =>
    setDates.has(toDateString(date));

  const handleDatePress = (date: Date) => {
    if (!hasSetsOnDate(date)) return;
    setSelectedDate(date);
    setShowDateSets(true);
  };
  const openPoint = (point: ChartPoint) => handleDatePress(point.date);

  const filteredExercises = useMemo(
    () =>
      availableExercises.filter((exercise) => {
        const query = searchQuery.toLowerCase();
        const matchesSearch =
          searchQuery.length === 0 ||
          exercise.name.toLowerCase().includes(query) ||
          exercise.primaryMuscles.some((muscle) =>
            muscle.toLowerCase().includes(query),
          );
        const hasData = exercise.totalSets > 0 || showZeroSetExercises;
        return matchesSearch && hasData;
      }),
    [availableExercises, searchQuery, showZeroSetExercises],
  );
  const zeroSetExerciseCount = useMemo(
    () => availableExercises.filter((e) => e.totalSets === 0).length,
    [availableExercises],
  );

  const selectedExerciseMeta = availableExercises.find(
    (e) => e.name === selectedExercise,
  );
  const chartWidth = (containerWidth || screenWidth - 40) - WIDGET_CARD_PADDING;

  const distinctMuscleGroups = useMemo(
    () =>
      Array.from(
        new Set(
          availableExercises
            .filter((e) => e.totalSets > 0)
            .flatMap((e) => e.primaryMuscles),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [availableExercises],
  );
  const mutedLine = (text: string): React.ReactNode => (
    <Note>{text}</Note>
  );

  const historyWindowNote =
    historyLimit != null && sessions.length >= historyLimit
      ? mutedLine(`Based on your last ${historyLimit} workouts.`)
      : null;
  const recordsWindowNote = recordsAllTime ? null : historyWindowNote;

  const renderSelectExerciseWidget = (): React.ReactNode => (
    <View>
      {selectedExercise &&
        focusMode === "exercise" &&
        selectedExerciseMeta?.name.toLowerCase().includes("assisted") &&
        !currentBodyWeight && (
          <View style={styles.warning}>
            <Text style={styles.warningTitle}>Body weight required</Text>
            <Text style={styles.warningText}>
              Body weight needed for accurate assisted exercise calculations
            </Text>
          </View>
        )}
      <TouchableOpacity
        style={styles.dropdownButton}
        onPress={() => setShowDropdown(true)}
        accessibilityRole='button'
        accessibilityLabel={`${selection ?? selectPrompt}, change selection`}
        accessibilityState={{ expanded: showDropdown }}
      >
        <View style={styles.dropdownButtonLeft}>
          <Text style={styles.dropdownButtonText}>
            {selection ?? selectPrompt}
          </Text>
          {focusMode === "exercise" &&
            selectedExercise &&
            !!selectedExerciseMeta?.primaryMuscles.length && (
              <Text style={styles.dropdownButtonSubtext}>
                {selectedExerciseMeta.primaryMuscles.join(", ")}
              </Text>
            )}
        </View>
        <Icon name='chevronDown' color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  const renderSetDataWidget = (): React.ReactNode => {
    if (!selection) return mutedLine(`${selectPrompt} to see its stats here.`);
    if (!exerciseData?.length) {
      return (
        <EmptyState
          title="No data yet"
          text={`No completed sets for "${selection}"`}
        />
      );
    }
    return (
      <StatTable
        rows={[
          ["Total sets", String(stats.totalSets)],
          ["Workouts", String(stats.totalWorkouts)],
          [stats.extremeWeightLabel, load(stats.extremeWeight)],
          ["Max reps", String(stats.maxReps)],
          ["Avg weight", load(stats.avgWeight)],
          ["Avg reps", fmt(stats.avgReps)],
        ]}
      />
    );
  };

  const renderLastWorkoutWidget = (): React.ReactNode => {
    if (!selection)
      return mutedLine(`${selectPrompt} to see your last workout.`);
    if (!stats.lastWorkout)
      return mutedLine(`No workouts logged yet for "${selection}".`);
    return (
      <Text style={styles.lastWorkoutDate}>
        {formatDateUtil(stats.lastWorkout, LONG_DATE)}
      </Text>
    );
  };

  const renderProgressWidget = (type: ProgressWidgetType): React.ReactNode => {
    const config = PROGRESS_WIDGET_CONFIG[type];
    if (!selection || !exerciseData?.length) return mutedLine(config.emptyText);
    return (
      <ProgressChart
        title={config.title}
        chartId={`analytics_${type}`}
        metrics={metricsFirst(config.metric)}
        chartWidth={chartWidth}
        onPointPress={openPoint}
      />
    );
  };

  const renderWorkoutHistoryWidget = (): React.ReactNode => {
    if (!selection)
      return mutedLine(`${selectPrompt} to see its history here.`);
    if (!exerciseData?.length)
      return mutedLine("No completed sets to show on the calendar yet.");
    return (
      <UniversalCalendar
        hasDataOnDate={hasSetsOnDate}
        onDatePress={handleDatePress}
        initialView='week'
        legendText={`Workout day for ${selection}`}
        dotColor={colors.success}
      />
    );
  };

  const renderInsightGuard = (emptyText: string): React.ReactNode | null => {
    if (!selection) return mutedLine(`${selectPrompt} to see this.`);
    if (insights.workingSetCount === 0) return mutedLine(emptyText);
    return null;
  };

  const volumeVerdict = (sets: number): string => {
    if (sets < WEEKLY_SET_TARGET.min)
      return `Below the ${WEEKLY_SET_TARGET.min} sets a week most muscles need to grow.`;
    if (sets > WEEKLY_SET_TARGET.max)
      return `Above ${WEEKLY_SET_TARGET.max} sets a week, where extra sets add little.`;
    return `Inside the ${WEEKLY_SET_TARGET.min} to ${WEEKLY_SET_TARGET.max} sets a week range.`;
  };

  const renderWeeklyVolumeWidget = (): React.ReactNode => {
    if (!selection || !weeklyVolume)
      return mutedLine(`${selectPrompt} to see its weekly sets.`);
    const { thisWeek, average } = weeklyVolume;
    return (
      <View>
        <StatTable
          rows={[
            ["This week", fmt(thisWeek)],
            ["4-week avg", average === null ? "-" : fmt(average)],
          ]}
        />
        {isGroupFocus &&
          mutedLine(
            `${volumeVerdict(average ?? thisWeek)} Secondary muscles count as half a set.`,
          )}
      </View>
    );
  };

  const trendColor = (change: number): string => {
    if (change > 0) return colors.success;
    if (change < 0) return colors.error;
    return colors.textMuted;
  };

  const renderGroupExercisesWidget = (): React.ReactNode => {
    if (!isGroupFocus) return mutedLine("Pick a muscle group to see this.");
    if (groupExercises.length === 0)
      return mutedLine(`No working sets for "${selection ?? ""}" yet.`);
    return (
      <View>
        {groupExercises.map((row, i) => (
          <ExercisePictureRow key={row.exerciseName} name={row.exerciseName}>
            <TouchableOpacity
              accessibilityRole='button'
              accessibilityLabel={`Analyze ${row.exerciseName}`}
              onPress={() => {
                setSelectedExercise(row.exerciseName);
                setFocusMode("exercise");
              }}
            >
              <Row
                title={row.exerciseName}
                meta={`${row.sets} sets`}
                last={i === groupExercises.length - 1}
                right={
                  <View style={styles.rowRight}>
                    <Value text={load(row.currentOneRepMax)} />
                    <Text
                      style={[
                        styles.trend,
                        { color: trendColor(row.oneRepMaxChange30d) },
                      ]}
                    >
                      {row.oneRepMaxChange30d === 0
                        ? "No change"
                        : signedPercent(row.oneRepMaxChange30d)}
                      , 30 days
                    </Text>
                  </View>
                }
              />
            </TouchableOpacity>
          </ExercisePictureRow>
        ))}
        {historyWindowNote}
      </View>
    );
  };

  const renderOneRepMaxWidget = (): React.ReactNode => {
    const guard = renderInsightGuard(
      "No working sets yet. Warm-ups don't count towards your 1RM.",
    );
    if (guard) return guard;
    return (
      <View>
        <Metric
          value={String(
            kgToDisplay(
              Number.parseFloat(fmt(insights.currentOneRepMax)),
              weightUnit,
            ),
          )}
          unit={weightUnit}
        />
        <View style={styles.metricStats}>
          <StatTable
            rows={[
              ["Best 1RM", load(insights.bestOneRepMax)],
              ["Last 30 days", signedPercent(insights.oneRepMaxChange30d)],
              ["Last 90 days", signedPercent(insights.oneRepMaxChange90d)],
            ]}
          />
        </View>
        <ProgressChart
          title='Estimated 1RM'
          chartId='analytics_1rm'
          metrics={metricsFirst("oneRepMax")}
          chartWidth={chartWidth}
          onPointPress={openPoint}
        />
        {historyWindowNote}
      </View>
    );
  };

  const renderRecordRow = (
    label: string,
    record: PersonalRecord | null,
    format: (value: number) => string,
  ): React.ReactNode => (
    <Row
      title={label}
      meta={
        record
          ? `${record.reps} reps, ${formatDateUtil(record.date)}`
          : undefined
      }
      right={<Value text={record ? format(record.value) : "-"} size={20} />}
    />
  );

  const renderPersonalRecordsWidget = (): React.ReactNode => {
    const guard = renderInsightGuard("No working sets to draw records from.");
    if (guard) return guard;
    const { records } = insights;
    return (
      <View>
        {renderRecordRow("Heaviest set", records.heaviestSet, load)}
        {renderRecordRow("Most reps", records.mostReps, fmt)}
        {renderRecordRow("Best estimated 1RM", records.bestOneRepMax, load)}
        {insights.repMaxTable.length > 0 && (
          <View style={styles.subheading}>
            <SectionLabel>Best at each rep count</SectionLabel>
          </View>
        )}
        {insights.repMaxTable.map((row, i) => (
          <Row
            key={row.reps}
            title={`${row.reps} rep${row.reps === 1 ? "" : "s"}`}
            meta={formatDateUtil(row.date)}
            last={i === insights.repMaxTable.length - 1}
            right={<Value text={load(row.load)} />}
          />
        ))}
        {recordsWindowNote}
      </View>
    );
  };

  const renderProgressRateWidget = (): React.ReactNode => {
    const guard = renderInsightGuard(
      "Log a few sessions to see how fast you're progressing.",
    );
    if (guard) return guard;
    return (
      <View>
        <StatTable
          rows={[
            [
              "1RM per week",
              `${insights.progressPerWeek > 0 ? "+" : ""}${load(insights.progressPerWeek)}`,
            ],
            [
              "Since last PR",
              insights.weeksSinceRecord === null
                ? "-"
                : `${fmt(insights.weeksSinceRecord)}w`,
            ],
          ]}
        />
        {insights.isStalled && (
          <Text style={styles.stalled}>
            No new personal record in over 4 weeks
          </Text>
        )}
        {recordsWindowNote}
      </View>
    );
  };

  const renderRepDistributionWidget = (): React.ReactNode => {
    const guard = renderInsightGuard("No working sets to break down yet.");
    if (guard) return guard;
    const { repRanges } = insights;
    return (
      <StatTable
        rows={[
          ["Strength, 1-5 reps", `${repRanges.strength}%`],
          ["Hypertrophy, 6-12 reps", `${repRanges.hypertrophy}%`],
          ["Endurance, 13+ reps", `${repRanges.endurance}%`],
        ]}
      />
    );
  };

  const renderTrainingFrequencyWidget = (): React.ReactNode => {
    const guard = renderInsightGuard("No sessions logged for this exercise.");
    if (guard) return guard;
    return (
      <StatTable
        rows={[
          ["Sessions / week", fmt(insights.sessionsPerWeek)],
          [
            "Typical gap",
            insights.medianDaysBetween === null
              ? "-"
              : `${fmt(insights.medianDaysBetween)}d`,
          ],
          [
            "Since last",
            insights.daysSinceLast === null
              ? "-"
              : `${insights.daysSinceLast}d`,
          ],
        ]}
      />
    );
  };

  const renderSetEfficiencyWidget = (): React.ReactNode => {
    const guard = renderInsightGuard(
      "Needs at least two working sets in a session.",
    );
    if (guard) return guard;
    return (
      <View>
        <StatTable
          rows={[
            ["Typical rest", restLabel(insights.medianRestSec)],
            [
              "Rep drop-off",
              insights.dropOffPct === null
                ? "-"
                : `${fmt(insights.dropOffPct)}%`,
            ],
          ]}
        />
        {insights.restPerformance &&
          mutedLine(
            `Resting ${restLabel(insights.restPerformance.longRestSec)}: ${fmt(
              insights.restPerformance.longRestDropOffPct,
            )}% drop-off, ${restLabel(
              insights.restPerformance.shortRestSec,
            )}: ${fmt(insights.restPerformance.shortRestDropOffPct)}%`,
          )}
      </View>
    );
  };

  const renderWidgetContent = (
    instance: WidgetInstance<AnalyticsWidgetType>,
  ): React.ReactNode => {
    if (!embedWidget && !fitsFocus(instance.type, isGroupFocus))
      return mutedLine(
        isGroupFocus
          ? "Shown for one exercise, since weight from different exercises can't be compared."
          : "Shown for a muscle group.",
      );
    switch (instance.type) {
      case "select_exercise":
        return renderSelectExerciseWidget();
      case "workout_history":
        return renderWorkoutHistoryWidget();
      case "set_data":
        return renderSetDataWidget();
      case "last_workout":
        return renderLastWorkoutWidget();
      case "weight_progress":
      case "reps_progress":
        return renderProgressWidget(instance.type);
      case "weekly_volume":
        return renderWeeklyVolumeWidget();
      case "group_exercises":
        return renderGroupExercisesWidget();
      case "one_rep_max":
        return renderOneRepMaxWidget();
      case "personal_records":
        return renderPersonalRecordsWidget();
      case "progress_rate":
        return renderProgressRateWidget();
      case "rep_distribution":
        return renderRepDistributionWidget();
      case "training_frequency":
        return renderTrainingFrequencyWidget();
      case "set_efficiency":
        return renderSetEfficiencyWidget();
      default:
        return mutedLine("Coming soon");
    }
  };

  // Edit mode keeps every widget, because a reorder saves only the ids it is given.
  const boardWidgets = widgetBoard.editMode
    ? widgets
    : widgets.filter((w) => fitsFocus(w.type, isGroupFocus));

  const showAnalyticsChrome =
    focusMode !== "training_summary" &&
    !isLoading &&
    !error &&
    !!sessions?.length;

  const renderModals = (): React.ReactNode => (
    <>
      <ModalSheet
        visible={showDropdown}
        onClose={() => {
          setShowDropdown(false);
          setSearchQuery("");
        }}
        title={
          focusMode === "exercise" ? "Select exercise" : "Select muscle group"
        }
        showCancelButton={false}
        showConfirmButton={false}
      >
        {focusMode === "exercise" ? (
          <>
            <View style={styles.searchContainer}>
              <TextInput
                style={styles.searchInput}
                placeholder='Search exercises...'
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCapitalize='none'
                autoCorrect={false}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  accessibilityRole='button'
                  accessibilityLabel='Clear search'
                  style={styles.clearSearchButton}
                  hitSlop={8}
                  onPress={() => setSearchQuery("")}
                >
                  <Icon name='close' size={16} />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.filterContainer}>
              <TouchableOpacity
                style={styles.filterButton}
                onPress={() => setShowZeroSetExercises(!showZeroSetExercises)}
                accessibilityRole='switch'
                accessibilityLabel='Show exercises with 0 sets'
                accessibilityState={{ checked: showZeroSetExercises }}
              >
                <Text style={styles.filterButtonText}>
                  {showZeroSetExercises ? "Hide" : "Show"} exercises with 0 sets
                </Text>
                <Icon
                  name={showZeroSetExercises ? "eye" : "eyeOff"}
                  color={colors.accent}
                />
              </TouchableOpacity>
              <Text style={styles.filterHint}>
                {zeroSetExerciseCount} exercises hidden
              </Text>
            </View>

            <FlatList
              data={filteredExercises}
              keyExtractor={(exercise) => exercise.name}
              style={styles.dropdownList}
              keyboardShouldPersistTaps='handled'
              ListEmptyComponent={
                <View style={styles.noResultsContainer}>
                  <Text style={styles.noResultsText}>
                    {searchQuery.length > 0
                      ? `No exercises match "${searchQuery}"`
                      : "No exercises with data"}
                  </Text>
                </View>
              }
              renderItem={({ item: exercise }) => (
                <ExercisePictureRow name={exercise.name}>
                  <TouchableOpacity
                    style={styles.dropdownItem}
                    onPress={() => {
                      setSelectedExercise(exercise.name);
                      setShowDropdown(false);
                      setSearchQuery("");
                    }}
                    accessibilityRole='radio'
                    accessibilityState={{
                      selected: selectedExercise === exercise.name,
                    }}
                  >
                    <View style={styles.dropdownItemContent}>
                      <Text
                        style={[
                          styles.dropdownItemText,
                          selectedExercise === exercise.name &&
                            styles.dropdownItemTextSelected,
                        ]}
                      >
                        {exercise.name}
                      </Text>
                      {exercise.primaryMuscles.length > 0 && (
                        <Text style={styles.dropdownItemMuscle}>
                          {exercise.primaryMuscles.join(", ")}
                        </Text>
                      )}
                    </View>
                    {selectedExercise === exercise.name && (
                      <Icon name='check' color={colors.accent} />
                    )}
                    <Value text={`${exercise.totalSets} sets`} />
                  </TouchableOpacity>
                </ExercisePictureRow>
              )}
            />
          </>
        ) : (
          <FlatList
            data={distinctMuscleGroups}
            keyExtractor={(group) => group}
            style={styles.dropdownList}
            ListEmptyComponent={
              <View style={styles.noResultsContainer}>
                <Text style={styles.noResultsText}>No muscle groups found</Text>
              </View>
            }
            renderItem={({ item: group }) => (
              <TouchableOpacity
                style={styles.dropdownItem}
                onPress={() => {
                  setSelectedMuscleGroup(group);
                  setShowDropdown(false);
                }}
                accessibilityRole='radio'
                accessibilityState={{ selected: selectedMuscleGroup === group }}
              >
                <Text
                  style={[
                    styles.dropdownItemText,
                    selectedMuscleGroup === group &&
                      styles.dropdownItemTextSelected,
                  ]}
                >
                  {group}
                </Text>
                {selectedMuscleGroup === group && (
                  <Icon name='check' color={colors.accent} />
                )}
              </TouchableOpacity>
            )}
          />
        )}
      </ModalSheet>

      <ModalSheet
        visible={showDateSets}
        onClose={() => setShowDateSets(false)}
        title={selectedDate ? formatDateUtil(selectedDate, LONG_DATE) : ""}
        showCancelButton={false}
        showConfirmButton={false}
        scrollable
      >
        {selectedDate &&
          getSetsForDate(selectedDate).map((set) => (
            <View
              key={`set-${set.date.getTime()}-${set.dayNumber}-${set.setNumber}`}
              style={styles.setRow}
            >
              <Row
                title={
                  isGroupFocus
                    ? `${set.exerciseName}, set ${set.setNumber}`
                    : `Set ${set.setNumber}`
                }
                meta={`${formatClockTime(set.date)}, ${dayLabel(set.dayNumber)}`}
                last
                right={
                  <>
                    <Value text={load(set.weight)} size={20} />
                    <Value text={`${set.reps} reps`} size={20} />
                  </>
                }
              />
              <DropChips
                drops={set.drops}
                unit={weightUnit}
                style={styles.setDrops}
              />
            </View>
          ))}
      </ModalSheet>
    </>
  );

  const renderExerciseAnalyticsBody = (): React.ReactNode => {
    if (isLoading) {
      return (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size='large' color={colors.accent} />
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

    if (!sessions?.length) {
      return (
        <EmptyState
          title="No data available"
          text="No workout sessions found"
          style={styles.emptyContainer}
        />
      );
    }

    return (
      <>
        {widgetsLoaded && widgets.length > 0 && (
          <WidgetEditHeader
            editMode={widgetBoard.editMode}
            onDone={() => widgetBoard.setEditMode(false)}
          />
        )}

        <WidgetsPanel
          widgets={boardWidgets}
          editMode={widgetBoard.editMode}
          onCycleSize={cycleWidgetSize}
          onRemove={removeWidget}
          onReorder={reorderWidgets}
          onCustomize={customizeWidget}
          renderContent={renderWidgetContent}
          registry={ANALYTICS_WIDGET_REGISTRY}
        />

        {widgetsLoaded && widgets.length > 0 && (
          <WidgetEditButton onPress={widgetBoard.openGallery} />
        )}

        {renderModals()}
      </>
    );
  };

  const renderEmbedStatus = (): React.ReactNode => {
    if (isLoading) return <ActivityIndicator color={colors.accent} />;
    if (error) return <Text style={styles.emptyText}>{error}</Text>;
    if (!sessions?.length)
      return <Text style={styles.emptyText}>No workout sessions found</Text>;
    return null;
  };

  if (embedWidget)
    return (
      <>
        {renderEmbedStatus() ?? renderWidgetContent(embedInstance(embedWidget))}
        {renderModals()}
      </>
    );

  return (
    <View style={{ flex: 1 }} {...widgetBoard.panHandlers}>
      {showAnalyticsChrome && widgetBoard.isPulling && (
        <WidgetPullHint armed={widgetBoard.pullArmed} />
      )}

      <ScrollView
        style={styles.container}
        contentContainerStyle={{ flexGrow: 1 }}
        scrollEnabled={!widgetBoard.isPulling}
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width - 40)}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.accent]}
              tintColor={colors.accent}
            />
          ) : undefined
        }
      >
        <View style={styles.content}>
          <ScreenTitle
            title={title}
            onPress={onTitlePress}
            accessibilityHint="Switches between clients"
          />

          <ScrollTabBar
            tabs={FOCUS_MODE_TABS}
            activeTab={focusMode}
            onTabChange={(tab) => {
              const mode = tab as FocusMode;
              setFocusMode(mode);
              if (mode === "muscleGroup" && !selectedMuscleGroup)
                setSelectedMuscleGroup(distinctMuscleGroups[0] ?? null);
            }}
            storageKey='exerciseAnalytics_focusModeTabConfig'
          />

          {focusMode === "training_summary" ? (
            <TrainingSummaryTab
              sessions={sessions}
              workoutData={workoutData}
              selectedSplit={selectedSplit}
              completedDays={completedDays}
              isLoading={isLoading}
              error={error}
              userId={userId}
            />
          ) : (
            renderExerciseAnalyticsBody()
          )}
        </View>
      </ScrollView>

      <WidgetGallery
        visible={widgetBoard.galleryVisible}
        onClose={widgetBoard.closeGallery}
        availableWidgets={availableToAdd.filter((def) =>
          fitsFocus(def.type, isGroupFocus),
        )}
        onAddWidget={widgetBoard.add}
        hasPlacedWidgets={widgets.length > 0}
        onEditWidgets={widgetBoard.editWidgets}
      />
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { ...SCREEN_PADDING, flexGrow: 1 },

    warning: { marginBottom: space.md, gap: space.xs },
    warningTitle: { fontSize: 16, fontWeight: "600", color: colors.warning },
    warningText: { fontSize: 14, color: colors.textSecondary },
    dropdownButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      minHeight: 44,
    },
    dropdownButtonLeft: { flex: 1 },
    dropdownButtonText: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    dropdownButtonSubtext: { fontSize: 14, color: colors.textMuted },
    searchContainer: { justifyContent: "center" },
    searchInput: {
      backgroundColor: colors.inputBackground,
      borderRadius: radius.md,
      padding: space.md,
      paddingRight: 44,
      fontSize: 16,
      color: colors.textPrimary,
    },
    clearSearchButton: {
      position: "absolute",
      right: space.sm,
      width: 28,
      height: 28,
      alignItems: "center",
      justifyContent: "center",
    },
    filterContainer: { paddingVertical: space.sm },
    filterButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 44,
    },
    filterButtonText: { fontSize: 14, fontWeight: "600", color: colors.accent },
    filterHint: { fontSize: 12, color: colors.textMuted },
    dropdownList: { flex: 1 },
    dropdownItem: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: space.md,
      minHeight: 48,
      paddingVertical: space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    dropdownItemContent: { flex: 1 },
    dropdownItemText: { fontSize: 16, color: colors.textPrimary },
    dropdownItemTextSelected: { color: colors.accent, fontWeight: "600" },
    dropdownItemMuscle: { fontSize: 14, color: colors.textMuted },
    noResultsContainer: { padding: 40, alignItems: "center" },
    noResultsText: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: "center",
    },
    setRow: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    setDrops: { marginTop: 0, marginBottom: space.md },
    loadingText: {
      marginTop: space.md,
      fontSize: 16,
      color: colors.textSecondary,
    },
    metricStats: { marginTop: space.sm, marginBottom: space.lg },
    rowRight: { alignItems: "flex-end" },
    trend: { fontSize: 12 },
    stalled: { marginTop: space.sm, fontSize: 14, color: colors.warning },
    subheading: { marginTop: space.lg },
    emptyContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 40,
    },
    emptyText: { fontSize: 14, color: colors.textSecondary },
    lastWorkoutDate: {
      fontSize: 16,
      color: colors.textPrimary,
      fontWeight: "600",
    },
  });
