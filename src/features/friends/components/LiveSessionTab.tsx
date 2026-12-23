import { captureException } from "@shared/services/crashReporting";
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Animated,
  type TextStyle,
} from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { ExercisePictureRow } from "@shared/components/ExercisePicture";
import { Bar, Button, EmptyState } from "@shared/components/ui";
import { sharingApi } from "../services";
import { mergeLiveSet } from "../utils";
import { normalizeExerciseName } from "@utils/exerciseMatching";
import { MuscleTags } from "@shared/components/MuscleTags";
import { formatClockTime, parseDate } from "@utils/format";
import { dayLabel } from "@utils/dayCarryOver";
import { sessionTitle } from "@shared/components/SessionDetails";
import { formatTime } from "@utils/timeEstimation";
import { useTheme } from "@shared/context/ThemeContext";
import { useWorkoutPick } from "@shared/context/WorkoutContext";
import { kgToDisplay } from "@features/workout/utils";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type { SetTiming } from "@shared/types";
import type {
  Friend,
  LiveData,
  ProgramDay,
  ProgramExercise,
  ReceivedProgram,
  Phase,
  ExerciseEntry,
} from "../types";
interface LiveSessionTabProps {
  readonly friend: Friend;
  readonly isVisible: boolean;
  readonly receivedPrograms?: ReceivedProgram[];
  /**
   * Registers an inbound-message listener and returns its unsubscribe. A
   * subscription rather than the latest message so a burst of live sets can't
   * overwrite each other between renders.
   */
  readonly subscribeToSocket?: (
    handler: (msg: {
      type: string;
      /** live_set_recorded carries just the set that was recorded, not the
       *  whole session (pushLiveSetToWatchers on the server). */
      set?: SetTiming;
      sessionId?: number | string;
      friendId?: string;
    }) => void,
  ) => () => void;
}

interface RetryScreen {
  title: string;
  sub: string;
  button: string;
}

interface PlannedExercise {
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  totalSets: number;
}

function dayExercises(day: ProgramDay): ProgramExercise[] {
  if (Array.isArray(day.exercises)) return day.exercises;
  const groups = day.split ?? day.people;
  if (!groups) return [];
  return Object.values(groups).flatMap((group) => group?.exercises ?? []);
}

function entryFromLoggedSets(
  key: string,
  completedSetMap: Record<number, SetTiming>,
  timings: SetTiming[],
): ExerciseEntry {
  const sample = timings.find(
    (t) => normalizeExerciseName(t.exerciseName ?? "") === key,
  );
  return {
    exerciseName: sample?.exerciseName ?? key,
    primaryMuscles: sample?.exercisePrimaryMuscles ?? [],
    secondaryMuscles: sample?.exerciseSecondaryMuscles ?? [],
    totalSets: Math.max(...Object.keys(completedSetMap).map(Number)) + 1,
    completedSetMap,
  };
}

function elapsedFromStart(raw?: string): number {
  const start = parseDate(raw)?.getTime();
  return start === undefined ? 0 : Math.floor((Date.now() - start) / 1000);
}

function LiveDot() {
  const { colors } = useTheme();
  const liveDotSt = useMemo(() => makeLiveDotSt(colors), [colors]);
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.15,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);
  return <Animated.View style={[liveDotSt.dot, { opacity }]} />;
}

const makeLiveDotSt = (colors: ThemeColors) =>
  StyleSheet.create({
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.success,
      marginRight: 6,
    },
  });

interface SetCellProps {
  readonly setIndex: number;
  readonly setData: SetTiming | null;
}

const SetCell = React.memo(function SetCell({
  setIndex,
  setData,
}: SetCellProps) {
  const { colors } = useTheme();
  const exSt = useMemo(() => makeExStStyles(colors), [colors]);
  const { weightUnit } = useWorkoutPick("weightUnit");
  const drops = setData?.drops?.length ?? 0;

  return (
    <View style={exSt.set}>
      <Text style={[exSt.setNum, setData?.isWarmup && { color: colors.warning }]}>
        {setData?.isWarmup ? "W" : setIndex + 1}
      </Text>
      {setData && (
        <Figure style={exSt.setValue}>
          {kgToDisplay(Number(setData.weight) || 0, weightUnit)}
          <Text style={exSt.setUnit}> {weightUnit}</Text> × {setData.reps ?? 0}
        </Figure>
      )}
      {drops > 0 && (
        <Text style={exSt.setNum}>
          {drops} {drops === 1 ? "drop" : "drops"}
        </Text>
      )}
    </View>
  );
});

interface ExerciseRowProps {
  readonly exerciseName: string;
  readonly primaryMuscles: string[];
  readonly secondaryMuscles: string[];
  readonly totalSets: number;
  readonly completedSetMap: Record<number, SetTiming>;
  readonly last: boolean;
}

const ExerciseRow = React.memo(function ExerciseRow({
  exerciseName,
  primaryMuscles,
  secondaryMuscles,
  totalSets,
  completedSetMap,
  last,
}: ExerciseRowProps) {
  const { colors } = useTheme();
  const exSt = useMemo(() => makeExStStyles(colors), [colors]);
  const completedCount = Object.keys(completedSetMap).length;
  const allDone = totalSets > 0 && completedCount >= totalSets;

  return (
    <View style={[exSt.row, !last && exSt.divider]}>
      <View style={exSt.header}>
        <View style={exSt.info}>
          <ExercisePictureRow name={exerciseName}>
            <Text style={exSt.name}>{exerciseName}</Text>
            <MuscleTags
              primaryMuscles={primaryMuscles}
              secondaryMuscles={secondaryMuscles}
            />
          </ExercisePictureRow>
        </View>
        <Text style={[exSt.count, allDone && { color: colors.success }]}>
          {completedCount}/{totalSets}
        </Text>
      </View>
      <View style={exSt.sets}>
        {Array.from({ length: totalSets }, (_, i) => (
          <SetCell
            key={i}
            setIndex={i}
            setData={completedSetMap[i] ?? null}
          />
        ))}
      </View>
    </View>
  );
});

const makeExStStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: { paddingVertical: 16 },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginBottom: 12,
    },
    info: { flex: 1, marginRight: 12 },
    name: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: 4,
    },
    count: { fontSize: 14, fontWeight: "600", color: colors.textMuted },
    sets: { flexDirection: "row", flexWrap: "wrap", rowGap: 12, columnGap: 24 },
    set: { minWidth: 24 },
    setNum: { fontSize: 12, color: colors.textMuted },
    setValue: { fontSize: 16, color: colors.textPrimary },
    setUnit: { fontSize: 12, color: colors.textMuted },
  });

// Keeps the per-second tick here so the watch view doesn't re-render on it.
function ElapsedClock({
  startRaw,
  style,
}: Readonly<{
  startRaw?: string;
  style: TextStyle;
}>) {
  const [sec, setSec] = useState(() => elapsedFromStart(startRaw));
  useEffect(() => {
    setSec(elapsedFromStart(startRaw));
  }, [startRaw]);
  useEffect(() => {
    if (!startRaw) return;
    const tick = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(tick);
  }, [startRaw]);
  return <Text style={style}>{formatTime(sec)}</Text>;
}

export default function LiveSessionTab({
  friend,
  isVisible,
  receivedPrograms = [],
  subscribeToSocket,
}: LiveSessionTabProps) {
  const { colors } = useTheme();
  const st = useMemo(() => makeStStyles(colors), [colors]);
  const { weightUnit } = useWorkoutPick("weightUnit");
  const [phase, setPhase] = useState<Phase>("idle");
  const [liveData, setLiveData] = useState<LiveData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [watchedSessionId, setWatchedSessionId] = useState<string | null>(null);

  const startWatching = useCallback(async () => {
    if (!friend?.id) return;
    setPhase("checking");
    setLiveData(null);
    setWatchedSessionId(null);
    try {
      const active = await sharingApi.getFriendActiveSession(friend.id);
      if (!active?.sessionId) {
        setPhase("no_session");
        return;
      }

      const live = await sharingApi.getFriendLiveSession(
        friend.id,
        active.sessionId,
      );
      if (!live) {
        setPhase("no_session");
        return;
      }

      setLiveData(live);
      setWatchedSessionId(String(active.sessionId));
      setPhase("watching");
    } catch (error) {
      captureException(error, { stage: "loadLiveSession" });
      setPhase("error");
    }
  }, [friend?.id]);

  useEffect(() => {
    if (isVisible) void startWatching();
  }, [isVisible, startWatching]);

  useEffect(() => {
    if (!subscribeToSocket || phase !== "watching") return;

    return subscribeToSocket((msg) => {
      if (msg.type === "live_set_recorded" && msg.set) {
        const incoming = msg.set;
        setLiveData((prev) =>
          mergeLiveSet(prev, incoming, msg.sessionId, watchedSessionId),
        );
      }

      if (msg.type === "friend_session_ended" && msg.friendId === friend?.id) {
        setPhase("ended");
      }
    });
  }, [subscribeToSocket, phase, friend?.id, watchedSessionId]);

  const onRefresh = async () => {
    setRefreshing(true);
    await startWatching();
    setRefreshing(false);
  };

  const programPlan = useMemo((): Map<string, PlannedExercise> | null => {
    if (!liveData?.dayNumber) return null;

    const prog = receivedPrograms.find((p) => p.senderId === friend?.id);
    if (!prog?.programData?.days) return null;

    const day = prog.programData.days.find(
      (d) => d.dayNumber === liveData.dayNumber,
    );
    if (!day) return null;

    const plan = new Map<string, PlannedExercise>();

    dayExercises(day).forEach((e) => {
      const key = normalizeExerciseName(e.name ?? "");
      if (!key) return;

      let totalSets = 0;
      const setsBySplit = e.setsBySplit;
      if (setsBySplit && typeof setsBySplit === "object") {
        totalSets = Math.max(
          ...Object.values(setsBySplit).map(Number).filter(Number.isFinite),
          0,
        );
      } else if (typeof e.sets === "number") {
        totalSets = e.sets;
      }

      if (!plan.has(key) || (plan.get(key)?.totalSets ?? 0) < totalSets) {
        plan.set(key, {
          name: e.name ?? key,
          primaryMuscles: e.primaryMuscles ?? [],
          secondaryMuscles: e.secondaryMuscles ?? [],
          totalSets,
        });
      }
    });

    return plan.size > 0 ? plan : null;
  }, [liveData?.dayNumber, receivedPrograms, friend?.id]);

  const exerciseList = useMemo((): ExerciseEntry[] => {
    const timings = liveData?.setTimings ?? [];
    const completedByExercise = new Map<string, Record<number, SetTiming>>();
    timings.forEach((t) => {
      if (!Number.isFinite(t.setIndex)) return;
      const key = normalizeExerciseName(t.exerciseName ?? "");
      if (!completedByExercise.has(key)) completedByExercise.set(key, {});
      completedByExercise.get(key)![t.setIndex] = t;
    });

    if (programPlan) {
      const list: ExerciseEntry[] = [];
      const coveredKeys = new Set<string>();

      programPlan.forEach((info, key) => {
        coveredKeys.add(key);
        const completedSetMap = completedByExercise.get(key) ?? {};
        const maxLoggedIndex = Object.keys(completedSetMap).reduce(
          (max, i) => Math.max(max, Number.parseInt(i)),
          -1,
        );
        const totalSets = Math.max(info.totalSets, maxLoggedIndex + 1);
        list.push({
          exerciseName: info.name,
          primaryMuscles: info.primaryMuscles,
          secondaryMuscles: info.secondaryMuscles,
          totalSets,
          completedSetMap,
        });
      });

      completedByExercise.forEach((completedSetMap, key) => {
        if (coveredKeys.has(key)) return;
        list.push(entryFromLoggedSets(key, completedSetMap, timings));
      });
      return list;
    }

    return Array.from(completedByExercise.entries()).map(([key, completed]) =>
      entryFromLoggedSets(key, completed, timings),
    );
  }, [liveData, programPlan]);

  const sessionMuscles = [
    ...(liveData?.primaryMuscles ?? []),
    ...(liveData?.secondaryMuscles ?? []),
  ];
  const latestSet = liveData?.setTimings?.at(-1);
  const totalCompleted = liveData?.setTimings?.length ?? 0;
  const totalPlanned = exerciseList.reduce((n, e) => n + e.totalSets, 0);
  const progressPct =
    totalPlanned > 0 ? Math.min((totalCompleted / totalPlanned) * 100, 100) : 0;

  const title = liveData ? sessionTitle(liveData) : "";

  if (phase === "idle" || phase === "checking") {
    return (
      <View style={st.center}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={st.centerSub}>Loading live session…</Text>
      </View>
    );
  }

  const retryScreens: Partial<Record<Phase, RetryScreen>> = {
    no_session: {
      title: `${friend?.username} isn't working out right now`,
      sub: "Come back when they start a session, or pull down to check again.",
      button: "Check again",
    },
    ended: {
      title: "Session ended",
      sub: `${friend?.username} finished their workout.`,
      button: "Check for new session",
    },
    error: {
      title: "Couldn't load session",
      sub: "Check your connection and try again.",
      button: "Retry",
    },
  };

  const retryScreen = retryScreens[phase];
  if (retryScreen) {
    return (
      <EmptyState
        title={retryScreen.title}
        text={retryScreen.sub}
        style={st.center}
      >
        <Button
          label={retryScreen.button}
          onPress={() => void startWatching()}
          style={{ alignSelf: "center" }}
        />
      </EmptyState>
    );
  }

  return (
    <ScrollView
      style={st.scroll}
      contentContainerStyle={st.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          colors={[colors.accent]}
          tintColor={colors.accent}
        />
      }
    >
      <View style={st.live}>
        <LiveDot />
        <Text style={st.liveText}>Live</Text>
        <Text style={st.meta}>{friend?.username}</Text>
      </View>

      {latestSet && (
        <View style={st.latest}>
          <ExercisePictureRow name={latestSet.exerciseName ?? ""}>
            <Text style={st.latestName}>{latestSet.exerciseName}</Text>
            <Figure style={st.latestValue}>
              {kgToDisplay(Number(latestSet.weight) || 0, weightUnit)}
              <Text style={st.latestUnit}> {weightUnit}</Text> ×{" "}
              {latestSet.reps ?? 0}
            </Figure>
          </ExercisePictureRow>
        </View>
      )}

      <View style={st.summary}>
        <Text style={st.day}>
          {dayLabel(liveData?.dayNumber)}
          {title ? `, ${title}` : ""}
        </Text>
        {sessionMuscles.length > 0 && (
          <Text style={st.meta}>{sessionMuscles.join(", ")}</Text>
        )}
        <Bar pct={progressPct} tone={colors.accent} />
        <View style={st.progressTextRow}>
          <Text style={st.meta}>
            {totalCompleted}
            {totalPlanned > 0 ? ` / ${totalPlanned}` : ""} sets,{" "}
            {exerciseList.length}{" "}
            {exerciseList.length === 1 ? "exercise" : "exercises"}
          </Text>
          <ElapsedClock startRaw={liveData?.startTime} style={st.clock} />
        </View>
        {liveData?.startTime ? (
          <Text style={st.meta}>
            Started at {formatClockTime(liveData.startTime)}
          </Text>
        ) : null}
        {!programPlan && (
          <Text style={st.meta}>
            Ask {friend?.username} to share their program to see all planned
            sets
          </Text>
        )}
      </View>

      {exerciseList.length === 0 ? (
        <Text style={st.meta}>No sets logged yet. Pull down to refresh</Text>
      ) : (
        <View style={st.exercises}>
          {exerciseList.map((e, i) => (
            <ExerciseRow
              key={e.exerciseName}
              exerciseName={e.exerciseName}
              primaryMuscles={e.primaryMuscles}
              secondaryMuscles={e.secondaryMuscles}
              totalSets={e.totalSets}
              completedSetMap={e.completedSetMap}
              last={i === exerciseList.length - 1}
            />
          ))}
        </View>
      )}

      <Text style={st.refreshHint}>Updates live. Pull down to refresh now</Text>
    </ScrollView>
  );
}

const makeStStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 40,
      minHeight: 400,
    },
    centerSub: { fontSize: 14, color: colors.textMuted, marginTop: 8 },
    scroll: { flex: 1, backgroundColor: colors.background },
    scrollContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 48 },
    live: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
    liveText: {
      color: colors.success,
      fontWeight: "600",
      fontSize: 14,
      marginRight: 8,
    },
    meta: { fontSize: 14, color: colors.textMuted },
    latest: { marginBottom: 24 },
    latestName: { fontSize: 16, fontWeight: "600", color: colors.textSecondary },
    latestValue: { fontSize: 40, color: colors.textPrimary },
    latestUnit: { fontSize: 16, color: colors.textMuted },
    summary: { gap: 8, marginBottom: 24 },
    day: { fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    progressTextRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 12,
    },
    clock: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
    exercises: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingHorizontal: 16,
    },
    refreshHint: { fontSize: 12, color: colors.textMuted, marginTop: 16 },
  });
