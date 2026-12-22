import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import ScreenTitle from "@shared/components/ScreenTitle";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
  AppState,
  type ScrollViewInstance,
} from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { Bar, Button, Note, radius, space } from "@shared/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { useWorkoutPick } from "@shared/context/WorkoutContext";
import { useAuth } from "@shared/context/AuthContext";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";
import UniversalCalendar from "@shared/components/UniversalCalendar";
import ModalSheet from "@shared/components/ModalSheet";
import { TrainerLoggedBadge, trainerLoggedLabel } from "@shared/components/TrainerLoggedBadge";
import { useAlert } from "@shared/components/CustomAlert";
import { showToast } from "@shared/components/toast";
import { workoutApi } from "@features/workout/services/index";
import { userFacingError } from "@shared/services/apiError";
import { formatTime } from "@utils/timeEstimation";
import {
  formatDate as formatDateUtil,
  formatClockTime,
  parseDate,
  toDateString,
} from "@utils/format";
import { visibleDaysForSplit } from "@utils/programDays";
import { dayLabel } from "@utils/dayCarryOver";
import {
  getDayOverviewTint,
  getDayOverviewTextColor,
} from "@features/workout/utils";
import { useWidgets, useWidgetBoard } from "@shared/context/hooks/useWidgets";
import WidgetGallery from "@shared/components/widgets/WidgetGallery";
import WidgetEditButton from "@shared/components/widgets/WidgetEditButton";
import {
  WidgetPullHint,
  WidgetEditHeader,
} from "@shared/components/widgets/WidgetBoardChrome";
import WidgetsPanel from "@shared/components/widgets/WidgetsPanel";
import ForeignWidget from "./ForeignWidget";
import TowelWidget from "./TowelWidget";
import { sorenessApi } from "@features/tracking/services";
import { needsFollowUp } from "@features/tracking/utils";
import HealthWidget from "@features/healthConnect/HealthWidget";
import { groupSessionExercises } from "@features/friends/utils";
import { SessionDetails, sessionTitle } from "@shared/components/SessionDetails";
import {
  HOME_WIDGET_REGISTRY,
  HOME_WIDGET_SOURCE,
  HOME_WIDGET_SUBSOURCE,
  DEFAULT_HOME_WIDGETS,
  type HomeWidgetType,
} from "./widgets";
import { computeWeeklyStreak, sessionDateKey } from "./streak";
import type {
  WorkoutData,
  WorkoutDay,
  WorkoutSession,
  FullSessionWithGroups,
  WidgetInstance,
  RootStackParamList,
} from "@shared/types";
import { STORAGE_KEYS } from "@shared/services/storage";
import { isServerless, onAppModeChange } from "@shared/services/appMode";
import { setAppRole } from "@shared/services/appRole";
import { useTutorial } from "@features/tutorial/TutorialContext";
import {
  describeLocalOnlyFeatures,
  onLocalOnlyFeaturesChange,
} from "@shared/services/localOnlyFeatures";
import {
  MIN_SERVER_VERSION,
  useOutdatedServer,
} from "@shared/services/serverVersion";
import { captureException, metric } from "@shared/services/crashReporting";
import { tutorialAnchor } from "@features/tutorial/anchors";
import { SCREEN_PADDING } from "@shared/layout";

// One year of near-daily training. The weekly streak and the calendar dots
// can only reach back as far as this fetch does, so it bounds both.
const SESSION_HISTORY_LIMIT = 365;
// Refetching on focus costs a 365-session payload, so it only pays off
// if the data could have changed since the last successful load.
const HISTORY_STALE_MS = 60 * 1000;


type NextWorkoutWidgetProps = {
  readonly selectedSplit: string | null;
  readonly workoutData: WorkoutData | null;
  readonly currentDay: number;
  readonly displayDay: number;
  readonly isDayLocked: (day: number) => boolean;
  readonly hasActiveSession: () => boolean;
  readonly onChangeDay: () => void;
  readonly onGoToWorkout: () => void;
  readonly onLogPastWorkout: () => void;
  readonly onCreatePlan: () => void;
  readonly colors: ThemeColors;
  readonly styles: ReturnType<typeof makeStyles>;
};

function getDayStatusLabel(locked: boolean, sessionActive: boolean): string {
  if (locked) return "Done";
  return sessionActive ? "In progress" : "Not started";
}

function NextWorkoutWidget({
  selectedSplit,
  workoutData,
  currentDay,
  displayDay,
  isDayLocked,
  hasActiveSession,
  onChangeDay,
  onGoToWorkout,
  onLogPastWorkout,
  onCreatePlan,
  colors,
  styles,
}: NextWorkoutWidgetProps): React.JSX.Element {
  if (!selectedSplit || !workoutData) {
    return (
      <SetUpPlanPrompt
        primary
        message="No workout plan yet. Set one up to see today's session here."
        onCreatePlan={onCreatePlan}
        styles={styles}
      />
    );
  }

  const dayTitle = getDayTitle(workoutData, currentDay);
  const locked = isDayLocked(currentDay);
  const sessionActive = hasActiveSession();
  let goLabel = "Start workout";
  if (locked) goLabel = "View workout";
  else if (sessionActive) goLabel = "Resume workout";

  return (
    <View>
      <View style={styles.nextDayHeader}>
        <Text style={styles.nextDayNumber}>{dayLabel(displayDay)}</Text>
        <Text style={styles.nextDayStatus}>
          {getDayStatusLabel(locked, sessionActive)}
        </Text>
      </View>
      {!!dayTitle && (
        <Text style={styles.nextDayMuscles} numberOfLines={2}>
          {dayTitle}
        </Text>
      )}
      <Button
        full
        variant="quiet"
        tone={getDayOverviewTint(colors, locked, false)}
        label={goLabel}
        onPress={onGoToWorkout}
        style={styles.goToWorkoutButton}
      />
      <View style={styles.dayActions}>
        <TouchableOpacity
          style={styles.dayAction}
          accessibilityRole='button'
          accessibilityLabel='Change day'
          ref={tutorialAnchor("home.changeDay")}
          onPress={onChangeDay}
        >
          <Text style={styles.dayActionText}>Change day</Text>
        </TouchableOpacity>
        {!locked && !sessionActive && (
          <TouchableOpacity
            style={styles.dayAction}
            accessibilityRole='button'
            accessibilityLabel='Log a past workout without timings'
            onPress={onLogPastWorkout}
          >
            <Text style={styles.dayActionText}>Log a past workout</Text>
          </TouchableOpacity>
        )}
      </View>
      {locked && (
        <Text style={styles.lockedHintText}>
          You finished this day. Pick another to keep training.
        </Text>
      )}
    </View>
  );
}

type WeeklyProgressWidgetProps = {
  readonly selectedSplit: string | null;
  readonly days: readonly { day: WorkoutDay; displayNumber: number }[];
  readonly currentDay: number;
  readonly isDayLocked: (day: number) => boolean;
  readonly onCreatePlan: () => void;
  readonly colors: ThemeColors;
  readonly styles: ReturnType<typeof makeStyles>;
};

function SetUpPlanPrompt({
  message,
  primary,
  onCreatePlan,
  styles,
}: {
  readonly message: string;
  readonly primary?: boolean;
  readonly onCreatePlan: () => void;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  return (
    <View style={styles.widgetEmpty}>
      <Text style={styles.widgetLineMuted}>{message}</Text>
      <Button
        variant={primary ? "primary" : "quiet"}
        size={primary ? "md" : "sm"}
        label="Set up a plan"
        accessibilityLabel="Set up a workout plan"
        onPress={onCreatePlan}
      />
    </View>
  );
}

function HistoryLoadFailed({
  onRetry,
  styles,
}: {
  readonly onRetry: () => void;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  return (
    <View style={styles.widgetEmpty}>
      <Text style={styles.widgetLineMuted}>Couldn't load your history.</Text>
      <Button
        variant="quiet"
        size="sm"
        label="Retry"
        accessibilityLabel="Retry loading workout history"
        onPress={onRetry}
      />
    </View>
  );
}

function WeeklyProgressWidget({
  selectedSplit,
  days,
  currentDay,
  isDayLocked,
  onCreatePlan,
  colors,
  styles,
}: WeeklyProgressWidgetProps): React.JSX.Element {
  if (!selectedSplit || days.length === 0) {
    return (
      <SetUpPlanPrompt
        message="Set up a plan to see this week's progress here."
        onCreatePlan={onCreatePlan}
        styles={styles}
      />
    );
  }

  const total = days.length;
  const lockedCount = days.filter(({ day }) => isDayLocked(day.dayNumber)).length;
  const percent = total > 0 ? Math.round((lockedCount / total) * 100) : 0;

  return (
    <View style={styles.weeklyProgressWrap}>
      <View style={styles.figureRow}>
        <Figure style={styles.weeklyProgressPercent}>{percent}%</Figure>
        <Text style={styles.figureUnit}>
          {lockedCount}/{total} days done
        </Text>
      </View>
      <View
        accessible
        accessibilityRole='progressbar'
        accessibilityLabel={`${lockedCount} of ${total} days done this week`}
        accessibilityValue={{ min: 0, max: 100, now: percent }}
      >
        <Bar
          pct={percent}
          tone={percent === 100 ? colors.success : colors.accent}
        />
      </View>
      <View
        style={styles.weeklyProgressDots}
        importantForAccessibility='no-hide-descendants'
      >
        {days.map(({ day, displayNumber }) => (
          <WeeklyProgressDot
            key={day.dayNumber}
            label={displayNumber}
            done={isDayLocked(day.dayNumber)}
            isToday={day.dayNumber === currentDay}
            colors={colors}
            styles={styles}
          />
        ))}
      </View>
    </View>
  );
}

function WeeklyProgressDot({
  label,
  done,
  isToday,
  colors,
  styles,
}: {
  readonly label: number;
  readonly done: boolean;
  readonly isToday: boolean;
  readonly colors: ThemeColors;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  return (
    <View
      style={[
        styles.weeklyProgressDot,
        done && styles.weeklyProgressDotDone,
        isToday && !done && styles.weeklyProgressDotToday,
      ]}
    >
      {done ? (
        <Icon name="check" size={14} color={colors.textOnAccent} />
      ) : (
        <Figure
          style={[
            styles.weeklyProgressDotNumber,
            isToday && styles.weeklyProgressDotNumberToday,
          ]}
        >
          {label}
        </Figure>
      )}
    </View>
  );
}

type WorkoutStreakWidgetProps = {
  readonly loadingHistory: boolean;
  readonly loadFailed: boolean;
  readonly onRetry: () => void;
  readonly weeklyStreak: { count: number; currentWeekLogged: boolean };
  readonly historyBounded: boolean;
  readonly colors: ThemeColors;
  readonly styles: ReturnType<typeof makeStyles>;
};

function getStreakSubtitle(weeklyStreak: {
  count: number;
  currentWeekLogged: boolean;
}): string {
  if (weeklyStreak.currentWeekLogged) return "Logged this week";
  if (weeklyStreak.count > 0) return "Log a workout this week to keep it going";
  return "Complete a workout to start your streak";
}

function WorkoutStreakWidget({
  loadingHistory,
  loadFailed,
  onRetry,
  weeklyStreak,
  historyBounded,
  colors,
  styles,
}: WorkoutStreakWidgetProps): React.JSX.Element {
  if (loadingHistory) {
    return (
      <View style={styles.streakLoading}>
        <ActivityIndicator
          color={colors.accent}
          accessibilityLabel='Loading workout history'
        />
      </View>
    );
  }
  if (loadFailed) return <HistoryLoadFailed onRetry={onRetry} styles={styles} />;

  return (
    <View
      style={styles.streakWrap}
      accessible
      accessibilityLabel={`${weeklyStreak.count}${historyBounded ? " or more" : ""} week streak. ${getStreakSubtitle(weeklyStreak)}`}
    >
      <View style={styles.figureRow}>
        <Figure style={styles.streakNumber}>
          {weeklyStreak.count}
          {historyBounded ? "+" : ""}
        </Figure>
        <Text style={styles.figureUnit}>week streak</Text>
      </View>
      <Text style={styles.streakSub}>{getStreakSubtitle(weeklyStreak)}</Text>
    </View>
  );
}

function SwitchToTrainerWidget({
  isOffline,
  styles,
}: {
  readonly isOffline: boolean;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  const { offerTrainerTour } = useTutorial();
  return (
    <TouchableOpacity
      style={[styles.trainerSwitch, isOffline && styles.widgetDisabled]}
      disabled={isOffline}
      onPress={() => {
        void setAppRole("trainer");
        offerTrainerTour();
      }}
      accessibilityRole='button'
      accessibilityLabel={isOffline ? "Trainer Mode needs online mode" : "Switch to Trainer Mode"}
      accessibilityState={{ disabled: isOffline }}
    >
      <Text style={styles.trainerTitle}>Trainer mode</Text>
      <Text style={styles.streakSub}>
        {isOffline ? "Needs online mode" : "Tap to coach your clients"}
      </Text>
    </TouchableOpacity>
  );
}

type WorkoutCalendarWidgetProps = {
  readonly loadingHistory: boolean;
  readonly loadFailed: boolean;
  readonly onRetry: () => void;
  readonly colors: ThemeColors;
  readonly hasSessionOnDate: (date: Date) => boolean;
  readonly onDatePress: (date: Date) => void;
  readonly styles: ReturnType<typeof makeStyles>;
};

function WorkoutCalendarWidget({
  loadingHistory,
  loadFailed,
  onRetry,
  colors,
  hasSessionOnDate,
  onDatePress,
  styles,
}: WorkoutCalendarWidgetProps): React.JSX.Element {
  if (loadingHistory) {
    return (
      <View style={styles.calendarLoading}>
        <ActivityIndicator
          color={colors.accent}
          accessibilityLabel='Loading workout history'
        />
      </View>
    );
  }
  if (loadFailed) return <HistoryLoadFailed onRetry={onRetry} styles={styles} />;

  return (
    <UniversalCalendar
      hasDataOnDate={hasSessionOnDate}
      onDatePress={onDatePress}
      initialView='month'
      legendText='Workout day'
      dotColor={colors.success}
    />
  );
}

function getDayTitle(
  workoutData: WorkoutData | null,
  dayNumber: number,
): string {
  const day = workoutData?.days?.find(
    (d: WorkoutDay) => d.dayNumber === dayNumber,
  );
  return day?.primaryMuscles?.join(", ") ?? "";
}

function formatSessionTime(dateString: string | null | undefined): string {
  const date = parseDate(dateString);
  return date ? formatClockTime(date) : "";
}


export default function HomeScreen(): React.JSX.Element {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const { logout, user, recheckConsent } = useAuth();
  const outdatedServer = useOutdatedServer(user?.id);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const {
    workoutData,
    selectedSplit,
    currentDay,
    saveCurrentDay,
    isDayLocked,
    fetchSessionHistory,
    syncFromServer,
    hasActiveSession,
    startWorkout,
    currentSessionId,
    userId,
  } = useWorkoutPick(
    "workoutData",
    "selectedSplit",
    "currentDay",
    "saveCurrentDay",
    "isDayLocked",
    "fetchSessionHistory",
    "syncFromServer",
    "hasActiveSession",
    "startWorkout",
    "currentSessionId",
    "userId",
  );
  const { alert, AlertComponent } = useAlert();
  const [showDayPicker, setShowDayPicker] = useState<boolean>(false);
  const [sessionHistory, setSessionHistory] = useState<WorkoutSession[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const historyRequestRef = useRef(0);
  const isMountedRef = useRef(true);
  const historyFetchedAtRef = useRef(0);

  useEffect(
    () =>
      onLocalOnlyFeaturesChange(({ nowLocal, nowOnServer }) => {
        const lines: string[] = [];
        if (nowOnServer.length) {
          lines.push(
            `${describeLocalOnlyFeatures(nowOnServer)} ${nowOnServer.length > 1 ? "are" : "is"} saved to your server again. Entries from the meantime stay on this phone.`,
          );
        }
        if (nowLocal.length) {
          lines.push(
            `${describeLocalOnlyFeatures(nowLocal)} now ${nowLocal.length > 1 ? "stay" : "stays"} on this phone. Older entries on your server are hidden for now.`,
          );
        }
        alert("Where your data is saved changed", lines.join("\n\n"), [
          { text: "OK" },
        ]);
        if (nowOnServer.length) recheckConsent();
      }),
    [alert, recheckConsent],
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const [selectedSession, setSelectedSession] =
    useState<FullSessionWithGroups | null>(null);
  const [showSessionDetails, setShowSessionDetails] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<boolean>(false);
  const [loadingSessionId, setLoadingSessionId] = useState<
    string | number | null
  >(null);
  const sessionLoadingRef = useRef(false);
  const {
    widgets,
    isLoaded: widgetsLoaded,
    availableToAdd,
    addWidget,
    removeWidget,
    cycleWidgetSize,
    customizeWidget,
    reorderWidgets,
    resetToDefaults,
  } = useWidgets<HomeWidgetType>(userId ?? null, {
    registry: HOME_WIDGET_REGISTRY,
    defaults: DEFAULT_HOME_WIDGETS,
    storageKey: STORAGE_KEYS.HOME_WIDGETS,
  });

  const [isOffline, setIsOffline] = useState<boolean>(false);
  useEffect(() => {
    void isServerless().then(setIsOffline);
    return onAppModeChange.subscribe(() => {
      void isServerless().then(setIsOffline);
    });
  }, []);

  // Friends widgets are server-mediated, with nothing behind them in offline mode.
  const galleryWidgets = useMemo(
    () =>
      isOffline
        ? availableToAdd.filter(
            (def) => HOME_WIDGET_SOURCE[def.type] !== "Friends",
          )
        : availableToAdd,
    [isOffline, availableToAdd],
  );

  const [sorenessDue, setSorenessDue] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!widgets.some((w) => w.type === "doms_followup")) return;
      sorenessApi
        .getActiveSoreness()
        .then((res) => setSorenessDue((res.data ?? []).some((s) => needsFollowUp(s))))
        .catch(() => setSorenessDue(false));
    }, [widgets]),
  );

  const scrollRef = useRef<ScrollViewInstance>(null);
  // A widget added at the end of the board is otherwise below the fold, and
  // DOMS follow-up is hidden until one is due, so the add looked like a no-op.
  const [justAdded, setJustAdded] = useState<HomeWidgetType | null>(null);
  useFocusEffect(useCallback(() => () => setJustAdded(null), []));
  const addAndReveal = useCallback(
    async (type: HomeWidgetType) => {
      const result = await addWidget(type);
      if (result.success) {
        setJustAdded(type);
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300);
      }
      return result;
    },
    [addWidget],
  );

  const widgetBoard = useWidgetBoard(addAndReveal, {
    onError: (message) => alert("Can't add widget", message, [{ text: "OK" }]),
  });

  const { closeGallery } = widgetBoard;
  const restoreDefaults = useCallback(() => {
    closeGallery();
    void resetToDefaults();
  }, [closeGallery, resetToDefaults]);

  const visibleDays = useMemo(
    () => visibleDaysForSplit(workoutData?.days ?? [], selectedSplit),
    [workoutData, selectedSplit],
  );

  const displayDay = useMemo(
    () =>
      visibleDays.find(({ day }) => day.dayNumber === currentDay)
        ?.displayNumber ?? currentDay,
    [visibleDays, currentDay],
  );

  const [pastWorkoutDate, setPastWorkoutDate] = useState<Date | null>(null);

  const logPastWorkout = async (): Promise<void> => {
    if (!pastWorkoutDate) return;
    const startAt = new Date();
    startAt.setFullYear(
      pastWorkoutDate.getFullYear(),
      pastWorkoutDate.getMonth(),
      pastWorkoutDate.getDate(),
    );
    setPastWorkoutDate(null);
    const sessionId = await startWorkout(true, startAt).catch(() => null);
    if (sessionId) navigation.navigate("Workout");
    else alert("Couldn't start", "Couldn't start the workout. Try again.", [{ text: "OK" }]);
  };

  const pickPastWorkoutDate = (date: Date): void => {
    if (date <= new Date()) setPastWorkoutDate(date);
    else showToast("Pick today or an earlier day.");
  };

  const pastWorkoutDayDecoration = (date: Date) =>
    pastWorkoutDate && toDateString(date) === toDateString(pastWorkoutDate)
      ? { backgroundColor: colors.accent, textColor: colors.textOnAccent }
      : null;

  const renderWidgetContent = (
    instance: WidgetInstance<HomeWidgetType>,
  ): React.ReactNode => {
    switch (instance.type) {
      case "next_workout":
        return (
          <NextWorkoutWidget
            selectedSplit={selectedSplit}
            workoutData={workoutData}
            currentDay={currentDay}
            displayDay={displayDay}
            isDayLocked={isDayLocked}
            hasActiveSession={hasActiveSession}
            onChangeDay={openDayPicker}
            onGoToWorkout={() => navigation.navigate("Workout")}
            onLogPastWorkout={() => setPastWorkoutDate(new Date())}
            onCreatePlan={() => navigation.navigate("Plan")}
            colors={colors}
            styles={styles}
          />
        );
      case "weekly_progress":
        return (
          <WeeklyProgressWidget
            selectedSplit={selectedSplit}
            days={visibleDays}
            currentDay={currentDay}
            isDayLocked={isDayLocked}
            onCreatePlan={() => navigation.navigate("Plan")}
            colors={colors}
            styles={styles}
          />
        );
      case "workout_streak":
        return (
          <WorkoutStreakWidget
            loadingHistory={firstHistoryLoad}
            loadFailed={historyLoadFailed}
            onRetry={retryHistory}
            weeklyStreak={weeklyStreak}
            historyBounded={sessionHistory.length >= SESSION_HISTORY_LIMIT}
            colors={colors}
            styles={styles}
          />
        );
      case "workout_calendar":
        return (
          <WorkoutCalendarWidget
            loadingHistory={firstHistoryLoad}
            loadFailed={historyLoadFailed}
            onRetry={retryHistory}
            colors={colors}
            hasSessionOnDate={hasSessionOnDate}
            onDatePress={(date) => {
              if (hasSessionOnDate(date)) setSelectedDate(date);
              else showToast("No workout logged that day.");
            }}
            styles={styles}
          />
        );
      case "switch_to_trainer":
        return <SwitchToTrainerWidget isOffline={isOffline} styles={styles} />;
      case "towel":
        return <TowelWidget />;
      case "health_steps":
      case "health_heart_rate":
      case "health_sleep":
      case "health_steps_trend":
      case "health_heart_rate_trend":
      case "health_sleep_trend":
        return (
          <HealthWidget
            type={instance.type}
            onOpenSettings={() => navigation.navigate("Settings")}
          />
        );
      default:
        return (
          <ForeignWidget
            type={instance.type}
            onRemove={() => void removeWidget(instance.id)}
          />
        );
    }
  };

  function handleHistoryError(error: unknown): void {
    if ((error as Error)?.message === "SESSION_EXPIRED") {
      alert(
        "Session expired",
        "Your session has expired. Please log in again.",
        [
          {
            text: "OK",
            // Login isn't a registered route while signed in. Ending the
            // session swaps the navigator over to it.
            onPress: () => void logout(),
          },
        ],
        "warning",
      );
    }
  }

  // A user switch, or a workout starting or ending while this tab is in
  // the background, makes the loaded history stale regardless of its age.
  useEffect(() => {
    historyFetchedAtRef.current = 0;
  }, [userId, currentSessionId]);

  // The streak is relative to the current week, so it has to move on when
  // the app is left open across midnight.
  const [today, setToday] = useState(() => new Date());
  const refreshToday = useCallback(() => {
    const now = new Date();
    setToday((prev) => (toDateString(prev) === toDateString(now) ? prev : now));
  }, []);
  useFocusEffect(refreshToday);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshToday();
    });
    return () => sub.remove();
  }, [refreshToday]);

  // Logged sessions are listed whatever split is selected.
  // Filtering by split hid real history behind an empty state. The focus
  // refetch skips data that is still fresh. Pull-to-refresh and the error
  // retry bypass it.
  useFocusEffect(
    useCallback(() => {
      const stale = Date.now() - historyFetchedAtRef.current > HISTORY_STALE_MS;
      if (stale || hasActiveSession()) {
        loadSessionHistory().catch(handleHistoryError);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on focus, on a user switch, and when a workout starts or ends
    }, [userId, hasActiveSession]),
  );

  async function loadSessionHistory(): Promise<void> {
    const requestId = ++historyRequestRef.current;
    const isCurrent = () =>
      isMountedRef.current && historyRequestRef.current === requestId;
    setLoadingHistory(true);
    try {
      // No set timings. The calendar and streak only need start times,
      // and a session's details load on demand when it's opened.
      const sessions = await fetchSessionHistory(SESSION_HISTORY_LIMIT, false);
      if (!isCurrent()) return;
      setSessionHistory(sessions);
      setHistoryError(false);
      historyFetchedAtRef.current = Date.now();
    } catch (error) {
      if (isCurrent()) setHistoryError(true);
      throw error;
    } finally {
      if (isCurrent()) setLoadingHistory(false);
    }
  }

  async function onRefresh(): Promise<void> {
    setRefreshing(true);
    try {
      // Sync first: it replays sessions queued offline, which the history
      // fetch would otherwise miss.
      const synced = await syncFromServer();
      await loadSessionHistory();
      if (!synced) {
        showToast("Couldn't sync with the server. Showing what's on this device.");
      }
    } catch (error) {
      handleHistoryError(error);
    } finally {
      setRefreshing(false);
    }
  }

  function openDayPicker(): void {
    setShowDayPicker(true);
  }

  function changeDay(day: number): void {
    setShowDayPicker(false);
    saveCurrentDay(day).catch((error: unknown) => {
      captureException(error, { stage: "homeChangeDay" });
      alert(
        "Couldn't change day",
        "Your day wasn't changed. Try again.",
        [{ text: "OK" }],
        "error",
      );
    });
  }

  function handleSelectDay(day: number): void {
    const shownNumber =
      visibleDays.find((d) => d.day.dayNumber === day)?.displayNumber ?? day;
    if (day === currentDay) {
      setShowDayPicker(false);
      return;
    }

    if (hasActiveSession()) {
      if (isDayLocked(day)) {
        alert(
          "Day already completed",
          `You already finished Day ${shownNumber} this week, so your workout in progress can't move there. Pick another day or end the workout first.`,
          [{ text: "OK" }],
          "warning",
        );
        return;
      }
      alert(
        "Move workout",
        `Logged exercises move to Day ${shownNumber}. Ones you haven't started stay behind.\n\nShared exercises use Day ${shownNumber}'s sets and reps.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Move",
            onPress: () => changeDay(day),
          },
        ],
        "warning",
      );
      return;
    }

    changeDay(day);
    if (isDayLocked(day)) {
      showToast(`Day ${shownNumber} is done this week. Opened view-only.`);
    }
  }

  async function saveSessionNote(note: string | null): Promise<void> {
    if (!selectedSession) return;
    try {
      await workoutApi.updateSessionNote(selectedSession.id, note);
      setSelectedSession({ ...selectedSession, note });
    } catch (error) {
      alert(
        "Couldn't save note",
        userFacingError(error, "Check your connection and try again."),
        [{ text: "OK" }],
        "error",
      );
    }
  }

  async function handleSessionPress(session: WorkoutSession): Promise<void> {
    // A ref, not the state value, so two taps before the next render can't
    // both get through.
    if (sessionLoadingRef.current) return;
    sessionLoadingRef.current = true;
    setLoadingSessionId(session.id);
    try {
      const details = await workoutApi.getSession(session.id);

      details.groupedExercises = groupSessionExercises(details.setTimings);

      setSelectedSession(details);
      setShowSessionDetails(true);
    } catch (error) {
      console.error("Failed to load session details:", error);
      metric.count("home.session_details_load_failed");
      captureException(error, { stage: "loadSessionDetails" });
      alert(
        "Couldn't load session",
        "We couldn't load this workout. Check your connection and try again.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Retry",
            onPress: () => {
              handleSessionPress(session).catch(() => {});
            },
          },
        ],
        "error",
      );
    } finally {
      sessionLoadingRef.current = false;
      setLoadingSessionId(null);
    }
  }

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, WorkoutSession[]>();
    for (const session of sessionHistory) {
      const dateStr = sessionDateKey(session.startTime);
      if (!dateStr) continue;
      const existing = map.get(dateStr);
      if (existing) existing.push(session);
      else map.set(dateStr, [session]);
    }
    return map;
  }, [sessionHistory]);

  const weeklyStreak = useMemo(
    () => computeWeeklyStreak(sessionsByDate.keys(), today),
    [sessionsByDate, today],
  );

  const getSessionsForDate = useCallback(
    (date: Date): WorkoutSession[] =>
      sessionsByDate.get(toDateString(date)) ?? [],
    [sessionsByDate],
  );

  const hasSessionOnDate = useCallback(
    (date: Date): boolean => sessionsByDate.has(toDateString(date)),
    [sessionsByDate],
  );

  const firstHistoryLoad = loadingHistory && sessionHistory.length === 0;
  const historyLoadFailed =
    historyError && !loadingHistory && sessionHistory.length === 0;
  const retryHistory = () => {
    loadSessionHistory().catch(handleHistoryError);
  };
  // A history widget shows its own error and Retry, so the banner is only
  // for when none is on the board or older history is still showing.
  const showHistoryBanner =
    historyError &&
    (sessionHistory.length > 0 ||
      !widgets.some(
        (w) => w.type === "workout_streak" || w.type === "workout_calendar",
      ));
  const [serverNoticeOpen, setServerNoticeOpen] = useState(false);
  const [serverNoticeDismissed, setServerNoticeDismissed] = useState(false);

  const visibleWidgets =
    sorenessDue || widgetBoard.editMode || justAdded === "doms_followup"
      ? widgets
      : widgets.filter((w) => w.type !== "doms_followup");
  const nextWorkoutTint =
    selectedSplit && workoutData
      ? getDayOverviewTint(colors, isDayLocked(currentDay), false)
      : undefined;

  const sessionsForSelectedDate = selectedDate
    ? getSessionsForDate(selectedDate)
    : [];

  return (
    <SafeAreaView
      style={{ flex: 1 }}
      edges={["top"]}
      {...widgetBoard.panHandlers}
    >
      {widgetBoard.isPulling && (
        <WidgetPullHint armed={widgetBoard.pullArmed} />
      )}
      <ScrollView
        ref={scrollRef}
        style={styles.container}
        scrollEnabled={!widgetBoard.isPulling}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.accent]}
            tintColor={colors.accent}
            title='Pull to refresh'
            titleColor={colors.textSecondary}
          />
        }
      >
        <View style={styles.content}>
          <ScreenTitle
            title='Home'
            subtitle={
              selectedSplit ? null : "Set up a workout plan to get started"
            }
          />

          {outdatedServer && !serverNoticeDismissed && (
            <View style={styles.noticeBanner} accessibilityLiveRegion='polite'>
              <View style={styles.noticeBannerRow}>
                <Text style={styles.noticeBannerText}>
                  Your server is out of date. Some features are off.
                </Text>
                <TouchableOpacity
                  accessibilityRole='button'
                  accessibilityState={{ expanded: serverNoticeOpen }}
                  onPress={() => setServerNoticeOpen((open) => !open)}
                  style={styles.noticeBannerAction}
                >
                  <Text style={styles.noticeBannerLink}>
                    {serverNoticeOpen ? "Less" : "Details"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole='button'
                  accessibilityLabel='Dismiss server notice'
                  onPress={() => setServerNoticeDismissed(true)}
                  style={styles.noticeBannerAction}
                >
                  <Icon name="close" size={18} />
                </TouchableOpacity>
              </View>
              {serverNoticeOpen && (
                <Text style={styles.noticeBannerDetail}>
                  It runs version {outdatedServer.version}. Blocking, reporting,
                  data export, undoing program changes and changing day
                  mid-workout need version{" "}
                  {MIN_SERVER_VERSION} or newer. Ask the person who runs it to
                  update.
                </Text>
              )}
            </View>
          )}

          {showHistoryBanner && (
            <View style={styles.errorBanner} accessibilityLiveRegion='polite'>
              <Text style={styles.errorBannerText}>
                Couldn't load your workout history. Check your connection and
                try again.
              </Text>
              {loadingHistory ? (
                <ActivityIndicator
                  size='small'
                  color={colors.error}
                  accessibilityLabel='Retrying'
                />
              ) : (
                <TouchableOpacity
                  accessibilityRole='button'
                  accessibilityLabel='Retry loading workout history'
                  onPress={() => {
                    loadSessionHistory().catch(handleHistoryError);
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.errorBannerRetry}>Retry</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {widgetsLoaded && widgets.length > 0 && (
            <WidgetEditHeader
              editMode={widgetBoard.editMode}
              onDone={() => widgetBoard.setEditMode(false)}
            />
          )}

          {!widgetsLoaded && (
            <View
              accessible
              accessibilityLabel='Loading widgets'
              style={styles.skeletonWrap}
            >
              <View style={[styles.skeletonCard, styles.skeletonCardTall]} />
              <View style={styles.skeletonCard} />
              <View style={styles.skeletonCard} />
            </View>
          )}

          {widgetsLoaded && widgets.length === 0 && (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>
                No widgets on your home screen yet
              </Text>
              <Button label="Add a widget" onPress={widgetBoard.openGallery} />
              <Button
                variant="quiet"
                label="Restore default widgets"
                onPress={() => void resetToDefaults()}
              />
            </View>
          )}

          <WidgetsPanel
            widgets={visibleWidgets}
            editMode={widgetBoard.editMode}
            onCycleSize={cycleWidgetSize}
            onRemove={removeWidget}
            onReorder={reorderWidgets}
            onCustomize={customizeWidget}
            renderContent={renderWidgetContent}
            registry={HOME_WIDGET_REGISTRY}
            getCardBackgroundColor={(w) =>
              w.type === "next_workout" ? nextWorkoutTint : undefined
            }
            getHeaderTextColor={(w) =>
              w.type === "next_workout" && nextWorkoutTint
                ? getDayOverviewTextColor(colors)
                : undefined
            }
            getCardStyleOverride={(w) =>
              w.type === "next_workout" && nextWorkoutTint && !widgetBoard.editMode
                ? { borderColor: nextWorkoutTint }
                : undefined
            }
          />

          {widgetsLoaded && widgets.length > 0 && (
            <WidgetEditButton
              onPress={widgetBoard.openGallery}
              editMode={widgetBoard.editMode}
              onDone={() => widgetBoard.setEditMode(false)}
            />
          )}
        </View>

        <ModalSheet
          visible={showDayPicker}
          onClose={() => setShowDayPicker(false)}
          title='Select workout day'
          showCancelButton={false}
          showConfirmButton={false}
          scrollable
        >
          {visibleDays.length === 0 && (
            <SetUpPlanPrompt
              message='Your plan has no days to pick from yet.'
              onCreatePlan={() => {
                setShowDayPicker(false);
                navigation.navigate("Plan");
              }}
              styles={styles}
            />
          )}
          {visibleDays.map(({ day, displayNumber }) => (
            <DayOptionRow
              key={day.dayNumber}
              day={day}
              displayNumber={displayNumber}
              isCurrent={day.dayNumber === currentDay}
              isLocked={isDayLocked(day.dayNumber)}
              onPress={() => handleSelectDay(day.dayNumber)}
              colors={colors}
              styles={styles}
            />
          ))}
          <Note>
            Days you finished can be viewed but not changed. They reset every
            Monday.
          </Note>
        </ModalSheet>

        <ModalSheet
          visible={selectedDate !== null && !showSessionDetails}
          onClose={() => setSelectedDate(null)}
          title={
            selectedDate
              ? formatDateUtil(selectedDate, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })
              : ""
          }
          showCancelButton={false}
          showConfirmButton={false}
          scrollable
        >
          {sessionsForSelectedDate.length === 0 ? (
            <Note>No workouts logged on this day.</Note>
          ) : (
            sessionsForSelectedDate.map((session, index) => (
              <SessionListItem
                key={session.id}
                session={session}
                last={index === sessionsForSelectedDate.length - 1}
                loading={loadingSessionId === session.id}
                disabled={loadingSessionId !== null}
                onPress={() => handleSessionPress(session)}
                colors={colors}
                styles={styles}
              />
            ))
          )}
        </ModalSheet>

        <ModalSheet
          visible={pastWorkoutDate !== null}
          onClose={() => setPastWorkoutDate(null)}
          title='Log a past workout'
          subtitle='Pick the day you trained. Timings are not recorded.'
          confirmText='Start logging'
          onConfirm={() => void logPastWorkout()}
        >
          <UniversalCalendar
            onDatePress={pickPastWorkoutDate}
            initialView='month'
            getDayDecoration={pastWorkoutDayDecoration}
          />
        </ModalSheet>

        <ModalSheet
          visible={showSessionDetails}
          onClose={() => setShowSessionDetails(false)}
          title='Session details'
          showCancelButton={false}
          showConfirmButton={false}
          scrollable={true}
        >
          {selectedSession && (
            <SessionDetails
              session={selectedSession}
              onSaveNote={saveSessionNote}
            />
          )}
        </ModalSheet>
      </ScrollView>

      <WidgetGallery
        visible={widgetBoard.galleryVisible}
        onClose={widgetBoard.closeGallery}
        availableWidgets={galleryWidgets}
        onAddWidget={widgetBoard.add}
        hasPlacedWidgets={widgets.length > 0}
        onEditWidgets={widgetBoard.editWidgets}
        sources={HOME_WIDGET_SOURCE}
        subSources={HOME_WIDGET_SUBSOURCE}
        onRestoreDefaults={restoreDefaults}
      />

      {AlertComponent}
    </SafeAreaView>
  );
}

function DayOptionRow({
  day,
  displayNumber,
  isCurrent,
  isLocked,
  onPress,
  colors,
  styles,
}: {
  readonly day: WorkoutDay;
  readonly displayNumber: number;
  readonly isCurrent: boolean;
  readonly isLocked: boolean;
  readonly onPress: () => void;
  readonly colors: ThemeColors;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  return (
    <TouchableOpacity
      style={[styles.listRow, styles.listRowRule]}
      accessibilityRole='button'
      accessibilityLabel={[
        `Day ${displayNumber}`,
        (day.primaryMuscles ?? []).join(", "),
        isLocked ? "done this week, opens in view-only mode" : "",
        isCurrent ? "current day" : "",
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityState={{ selected: isCurrent }}
      onPress={onPress}
    >
      <View style={styles.listMain}>
        <Text
          style={[
            styles.listTitle,
            isLocked && styles.dayOptionTextComplete,
            isCurrent && styles.dayOptionTextCurrent,
          ]}
        >
          {`Day ${displayNumber}`}
        </Text>
        <Text style={styles.listMeta}>
          {(day.primaryMuscles ?? []).join(", ")}
        </Text>
        {isLocked && <Text style={styles.lockedText}>Done, tap to view</Text>}
      </View>
      {isCurrent && <Text style={styles.currentText}>Current</Text>}
      {isLocked && <Icon name="check" color={colors.success} />}
    </TouchableOpacity>
  );
}

function SessionListItem({
  session,
  last,
  loading,
  disabled,
  onPress,
  colors,
  styles,
}: {
  readonly session: WorkoutSession;
  readonly last: boolean;
  readonly loading: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly colors: ThemeColors;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  const title = sessionTitle(session);
  return (
    <TouchableOpacity
      style={[styles.listRow, !last && styles.listRowRule]}
      accessibilityRole='button'
      accessibilityLabel={[
        title
          ? `${dayLabel(session.dayNumber)}, ${title}`
          : dayLabel(session.dayNumber),
        formatSessionTime(session.startTime),
        session.totalDuration ? formatTime(session.totalDuration, "N/A") : "",
        `${session.completedSets} sets`,
        trainerLoggedLabel(session),
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled}
      onPress={onPress}
    >
      <View style={styles.listMain}>
        <Text style={styles.listTitle}>
          {title
            ? `${dayLabel(session.dayNumber)}, ${title}`
            : dayLabel(session.dayNumber)}
        </Text>
        <Text style={styles.listMeta}>
          {[
            formatSessionTime(session.startTime),
            session.totalDuration
              ? formatTime(session.totalDuration, "N/A")
              : "",
          ]
            .filter(Boolean)
            .join(", ")}
        </Text>
        <TrainerLoggedBadge {...session} />
      </View>
      <View style={styles.sessionSets}>
        <Figure style={styles.sessionSetsValue}>{session.completedSets}</Figure>
        <Text style={styles.listMeta}>sets</Text>
      </View>
      {loading ? (
        <ActivityIndicator size='small' />
      ) : (
        <Icon name="chevronRight" color={colors.textMuted} />
      )}
    </TouchableOpacity>
  );
}

const makeStyles = (colors: ThemeColors) => {
  const onTint = getDayOverviewTextColor(colors);
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: SCREEN_PADDING,
    errorBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      padding: space.md,
      marginBottom: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    errorBannerText: { flex: 1, fontSize: 14, color: colors.error },
    errorBannerRetry: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.accent,
      paddingVertical: space.sm,
    },
    noticeBanner: {
      paddingLeft: space.md,
      marginBottom: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    noticeBannerRow: { flexDirection: "row", alignItems: "center" },
    noticeBannerText: { flex: 1, fontSize: 14, color: colors.textSecondary },
    noticeBannerAction: {
      minWidth: 44,
      minHeight: 44,
      paddingHorizontal: space.sm,
      alignItems: "center",
      justifyContent: "center",
    },
    noticeBannerLink: { fontSize: 14, fontWeight: "600", color: colors.accent },
    noticeBannerDetail: {
      fontSize: 14,
      color: colors.textSecondary,
      paddingRight: space.md,
      paddingBottom: space.md,
    },
    skeletonWrap: { gap: space.md, marginBottom: space.xl },
    skeletonCard: {
      height: 70,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    skeletonCardTall: { height: 120 },
    widgetLineMuted: { fontSize: 14, color: colors.textSecondary },
    widgetEmpty: { gap: space.md },
    widgetDisabled: { opacity: 0.5 },
    emptyState: {
      alignItems: "center",
      gap: space.md,
      paddingVertical: space.xl,
    },
    emptyText: { fontSize: 16, color: colors.textMuted, textAlign: "center" },
    nextDayHeader: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      justifyContent: "space-between",
      columnGap: space.md,
    },
    nextDayNumber: { fontSize: 28, fontWeight: "700", color: onTint },
    nextDayStatus: { fontSize: 14, fontWeight: "600", color: onTint },
    nextDayMuscles: { fontSize: 16, color: onTint },
    goToWorkoutButton: { marginTop: space.lg, backgroundColor: onTint },
    dayActions: { flexDirection: "row", flexWrap: "wrap", columnGap: space.xl },
    dayAction: { minHeight: 44, justifyContent: "center" },
    dayActionText: { color: onTint, fontSize: 14, fontWeight: "600" },
    lockedHintText: { fontSize: 14, color: onTint },
    calendarLoading: { paddingVertical: 40, alignItems: "center" },
    figureRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      columnGap: space.sm,
    },
    figureUnit: { fontSize: 14, color: colors.textMuted },
    weeklyProgressWrap: { gap: space.md },
    weeklyProgressPercent: { fontSize: 28, color: colors.textPrimary },
    weeklyProgressDots: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    weeklyProgressDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    weeklyProgressDotToday: { borderColor: colors.accent },
    weeklyProgressDotDone: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    weeklyProgressDotNumber: { color: colors.textSecondary, fontSize: 12 },
    weeklyProgressDotNumberToday: { color: colors.accent },
    streakWrap: { gap: space.xs },
    streakLoading: { paddingVertical: space.lg, alignItems: "center" },
    streakNumber: { fontSize: 40, color: colors.textPrimary },
    streakSub: { fontSize: 14, color: colors.textSecondary },
    trainerSwitch: { minHeight: 44, justifyContent: "center", gap: space.xs },
    trainerTitle: { fontSize: 16, fontWeight: "600", color: colors.accent },
    listRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      minHeight: 44,
      paddingVertical: space.md,
    },
    listRowRule: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    listMain: { flex: 1, gap: 2 },
    listTitle: { fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    listMeta: { fontSize: 14, color: colors.textMuted },
    dayOptionTextCurrent: { color: colors.accent },
    dayOptionTextComplete: { color: colors.textMuted },
    lockedText: { fontSize: 14, color: colors.success },
    currentText: { fontSize: 14, fontWeight: "600", color: colors.accent },
    sessionSets: { flexDirection: "row", alignItems: "baseline", gap: space.xs },
    sessionSetsValue: { fontSize: 16, color: colors.textPrimary },
  });
};
