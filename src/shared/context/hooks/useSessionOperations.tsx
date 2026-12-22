import { useCallback, useMemo, useRef } from "react";
import { Alert } from "react-native";
import {
  getLocalISOString,
  isLocalSessionId,
  isSessionGone,
} from "../../../utils/session";
import { generateId } from "../../../utils/format";
import { weekStart } from "../../../utils/dayCompletion";
import { CUSTOM_DAY } from "../../../utils/dayCarryOver";
import { workoutApi as defaultWorkoutApi } from "@features/workout/services/index";
import {
  replaceSet,
  type WorkoutApi,
} from "@features/workout/services/workoutApiFactory";
import { countTowelUse } from "@features/homescreen/towels";
import { refreshSharedMachines } from "@features/friends/machineSharing";
import type {
  DropSegment,
  WorkoutData,
  WorkoutDay,
  PendingSync,
  SetDetail,
} from "../../types";
import type { CompletedDays, LockedDays } from "../../../utils/dayCompletion";
import {
  metric,
  log,
  captureException,
  trackWorkoutCompleted,
} from "../../services/crashReporting";
import { ApiError, userFacingError } from "../../services/apiError";
import { loadFromStorage } from "../../services/storage";


/**
 * The key to queue a failed direct call under. Reusing the direct call's key makes a
 * replay after a lost response harmless, but a malformed 2xx is cached under that key,
 * so it gets a fresh one or the replay would receive the same broken answer forever.
 */
const queueKeyAfter = (error: unknown, directKey: string): string =>
  error instanceof ApiError && error.status < 300 ? generateId("sync") : directKey;

export const TRAINEE_WRITE_REFUSED_MESSAGE =
  "You need to be online to log for a trainee. This set was not saved.";

// Writing for a trainee must never fall back to the offline queue: a `local_`
// id created here would belong to the trainer's device but the trainee's
// account. The marker lets callers roll back their optimistic state and tell
// the user, instead of the refusal being swallowed as a generic failure.
export const traineeWriteRefused = (): Error =>
  Object.assign(new Error(TRAINEE_WRITE_REFUSED_MESSAGE), {
    traineeWriteRefused: true,
  });

export const isTraineeWriteRefused = (error: unknown): error is Error =>
  (error as { traineeWriteRefused?: boolean } | null)?.traineeWriteRefused ===
  true;

interface UseSessionOperationsOptions {
  workoutStartTime: string | null;
  setWorkoutStartTime: (time: string | null) => void;
  /** A workout logged after the fact: every set and the end are stamped at the start, so no durations or rest are recorded. */
  untimedSession?: boolean;
  setUntimedSession?: (untimed: boolean) => void;
  currentSessionId: string | null;
  setCurrentSessionId: (id: string | null) => void;
  lastSetEndTime: string | null;
  setLastSetEndTime: (time: string | null) => void;
  lastActivityTime: number | null;
  setLastActivityTime: (time: number | null) => void;
  currentDay: number;
  selectedSplit: string | null;
  workoutData: WorkoutData | null;
  completedDays: CompletedDays;
  setCompletedDays: (days: CompletedDays) => void;
  lockedDays: LockedDays;
  setLockedDays: (days: LockedDays) => void;
  unlockedOverrides: Record<number, boolean>;
  setUnlockedOverrides: (overrides: Record<number, boolean>) => void;
  userId: string | null;
  saveToStorage: (
    key: string,
    value: unknown,
    userId: string | null,
  ) => Promise<boolean>;
  removeFromStorage: (key: string, userId: string | null) => Promise<boolean>;
  STORAGE_KEYS: {
    LAST_ACTIVITY_TIME: string;
    LAST_SET_END_TIME: string;
    LOCKED_DAYS: string;
    UNLOCKED_OVERRIDES: string;
    WORKOUT_START_TIME: string;
    UNTIMED_SESSION?: string;
    WORKOUT_NOTE?: string;
    CURRENT_SESSION_ID: string;
    COMPLETED_DAYS: string;
    PENDING_SYNCS: string;
  };
  addPendingSync: (sync: PendingSync) => Promise<void>;
  removePendingSyncs?: (
    match: (sync: PendingSync) => boolean,
  ) => Promise<number>;
  canQueueOffline?: boolean;
  useManualTime: boolean;
  fetchAnalytics?: (() => Promise<void>) | null;
  syncPendingData?: (() => Promise<void>) | null;
  pendingSyncs: PendingSync[];
  workoutApi?: WorkoutApi;
}

export interface SetDetailsOptions {
  drops?: DropSegment[];
  note?: string;
  isWarmup?: boolean;
  rir?: number;
  /** A deleted set being put back, so it keeps its original times. */
  restoring?: SetDetail;
}

export interface CustomStart {
  day: WorkoutDay;
  split: string;
}

interface UseSessionOperationsReturn {
  updateLastActivityTime: () => Promise<void>;
  clearActiveWorkout: () => Promise<void>;
  /**
   * Resolves the session id (a `local_` id when the start was queued offline),
   * or null when no session could be started. Concurrent calls share one start.
   * @param custom - A session-only day to start on in place of the current plan day.
   * @throws When a trainer write cannot go to the server, see `isTraineeWriteRefused`.
   */
  startWorkout: (
    untimed?: boolean,
    startAt?: Date,
    custom?: CustomStart,
  ) => Promise<string | null>;
  endWorkout: (autoCompleted?: boolean) => Promise<boolean>;
  saveSetDetails: (
    dayNumber: number,
    exerciseIndex: number,
    setIndex: number,
    weight: number,
    reps: number,
    details?: SetDetailsOptions,
  ) => Promise<boolean>;
  deleteSetDetails: (
    dayNumber: number,
    exerciseIndex: number,
    setIndex: number,
  ) => Promise<boolean>;
}

export const useSessionOperations = ({
  workoutStartTime,
  setWorkoutStartTime,
  untimedSession = false,
  setUntimedSession,
  currentSessionId,
  setCurrentSessionId,
  lastSetEndTime,
  setLastSetEndTime,
  setLastActivityTime,
  currentDay,
  selectedSplit,
  workoutData,
  completedDays,
  setCompletedDays,
  lockedDays,
  setLockedDays,
  unlockedOverrides,
  setUnlockedOverrides,
  userId,
  saveToStorage,
  removeFromStorage,
  STORAGE_KEYS,
  addPendingSync,
  removePendingSyncs,
  canQueueOffline = true,
  useManualTime,
  fetchAnalytics,
  syncPendingData,
  pendingSyncs,
  workoutApi = defaultWorkoutApi,
}: UseSessionOperationsOptions): UseSessionOperationsReturn => {
  // A save resumes after several awaits, by which time a sync or another set may have changed completedDays.
  // Synced only on a new prop value, so a re-render with the old one can't undo a write not yet committed.
  const latestCompletedDays = useRef(completedDays);
  const seenCompletedDays = useRef(completedDays);
  if (seenCompletedDays.current !== completedDays) {
    seenCompletedDays.current = completedDays;
    latestCompletedDays.current = completedDays;
  }
  const updateLastActivityTime = useCallback(async (): Promise<void> => {
    const now = Date.now();
    await saveToStorage(STORAGE_KEYS.LAST_ACTIVITY_TIME, now, userId);
    setLastActivityTime(now);
  }, [saveToStorage, STORAGE_KEYS, userId, setLastActivityTime]);

  const lockDay = useCallback(
    async (dayNumber: number): Promise<void> => {
      try {
        const newLockedDays = { ...lockedDays, [dayNumber]: true };
        await saveToStorage(STORAGE_KEYS.LOCKED_DAYS, newLockedDays, userId);
        setLockedDays(newLockedDays);

        if (unlockedOverrides[dayNumber]) {
          const newOverrides = { ...unlockedOverrides };
          delete newOverrides[dayNumber];
          await saveToStorage(
            STORAGE_KEYS.UNLOCKED_OVERRIDES,
            newOverrides,
            userId,
          );
          setUnlockedOverrides(newOverrides);
        }
      } catch (error) {
        console.error("Error locking day:", error);
      }
    },
    [
      lockedDays,
      setLockedDays,
      unlockedOverrides,
      setUnlockedOverrides,
      userId,
      saveToStorage,
      STORAGE_KEYS,
    ],
  );

  const clearActiveWorkout = useCallback(async (): Promise<void> => {
    try {
      console.debug("Clearing active workout session...");

      await removeFromStorage(STORAGE_KEYS.WORKOUT_START_TIME, userId);
      await removeFromStorage(STORAGE_KEYS.CURRENT_SESSION_ID, userId);
      await removeFromStorage(STORAGE_KEYS.LAST_ACTIVITY_TIME, userId);
      await removeFromStorage(STORAGE_KEYS.LAST_SET_END_TIME, userId);
      if (STORAGE_KEYS.UNTIMED_SESSION) {
        await removeFromStorage(STORAGE_KEYS.UNTIMED_SESSION, userId);
      }
      if (STORAGE_KEYS.WORKOUT_NOTE) {
        await removeFromStorage(STORAGE_KEYS.WORKOUT_NOTE, userId);
      }

      setWorkoutStartTime(null);
      setUntimedSession?.(false);
      setCurrentSessionId(null);
      setLastSetEndTime(null);
      setLastActivityTime(null);

      console.info("✓ Active workout session cleared");
    } catch (error) {
      console.error("Error clearing active workout:", error);
    }
  }, [
    removeFromStorage,
    STORAGE_KEYS,
    userId,
    setWorkoutStartTime,
    setUntimedSession,
    setCurrentSessionId,
    setLastSetEndTime,
    setLastActivityTime,
  ]);

  // Guards against a double-tap (or any other concurrent caller) firing two
  // overlapping calls before the first one's setState has re-rendered,
  // both would otherwise read stale null currentSessionId/workoutStartTime
  // and each start a session on the server.
  const startWorkoutInFlightRef = useRef<Promise<string | null> | null>(null);
  // saveSetDetails' `lastSetEndTime` closure still holds the *previous*
  // session's value right after startWorkout clears it, so the first set of a
  // fresh session would be timed from the last set of the old one.
  const sessionStartTimeRef = useRef<string | null>(null);
  const startWorkoutImplRef = useRef<
    | ((untimed: boolean, startAt?: Date, custom?: CustomStart) => Promise<string | null>)
    | null
  >(null);

  const startWorkout = useCallback(
    (untimed = false, startAt?: Date, custom?: CustomStart): Promise<string | null> => {
    if (startWorkoutInFlightRef.current) {
      return startWorkoutInFlightRef.current;
    }
    const promise = startWorkoutImplRef.current!(untimed, startAt, custom).finally(() => {
      startWorkoutInFlightRef.current = null;
    });
    startWorkoutInFlightRef.current = promise;
    return promise;
    },
    [],
  );

  const startWorkoutImpl = useCallback(async (
    untimed: boolean,
    startAt?: Date,
    custom?: CustomStart,
  ): Promise<string | null> => {
    try {
      if (workoutStartTime && currentSessionId) {
        console.debug(
          "Workout already started, returning existing session ID:",
          currentSessionId,
        );
        return currentSessionId;
      }

      sessionStartTimeRef.current = null;
      // Resolve the day before anything is persisted: bailing out after
      // writing WORKOUT_START_TIME would leave hasActiveSession() reporting
      // an active workout that has no session behind it.
      const day =
        custom?.day ?? workoutData?.days?.find((d) => d.dayNumber === currentDay);
      const split = custom ? custom.split : selectedSplit;
      if (!day) {
        console.error(
          "startWorkout: no matching day found for currentDay.",
          "workoutData may not be loaded yet, or currentDay is stale.",
          {
            currentDay,
            hasWorkoutData: !!workoutData,
            dayCount: workoutData?.days?.length,
          },
        );
        return null;
      }

      const startTime = getLocalISOString(startAt);
      sessionStartTimeRef.current = startTime;
      await saveToStorage(STORAGE_KEYS.WORKOUT_START_TIME, startTime, userId);
      setWorkoutStartTime(startTime);
      if (untimed && STORAGE_KEYS.UNTIMED_SESSION) {
        await saveToStorage(STORAGE_KEYS.UNTIMED_SESSION, true, userId);
        setUntimedSession?.(true);
      } else if (STORAGE_KEYS.UNTIMED_SESSION) {
        await removeFromStorage(STORAGE_KEYS.UNTIMED_SESSION, userId);
      }

      await updateLastActivityTime();

      let newSessionId: string | null = null;
      const localSessionId = generateId("local");

      const startKey = generateId("sync");

      const queueLocalSession = async (
        outcome: string,
        warning: string,
        syncId: string,
      ): Promise<string> => {
        if (!canQueueOffline) {
          // The start time was already persisted. Without a session id behind
          // it hasActiveSession() would report a workout that doesn't exist.
          await clearActiveWorkout();
          throw traineeWriteRefused();
        }
        await saveToStorage(
          STORAGE_KEYS.CURRENT_SESSION_ID,
          localSessionId,
          userId,
        );
        setCurrentSessionId(localSessionId);
        await addPendingSync({
          type: "startSession",
          syncId,
          localSessionId,
          data: {
            split: split ?? "",
            dayNumber: day.dayNumber,
            dayTitle: day.dayTitle,
            primaryMuscles: day.primaryMuscles,
            secondaryMuscles: day.secondaryMuscles,
          },
          timestamp: startTime,
        });
        console.warn(warning, localSessionId);
        metric.count("workout.session_started", 1, {
          attributes: { outcome },
        });
        return localSessionId;
      };

      try {
        const sessionId = await workoutApi.startSession(
          split,
          day.dayNumber,
          day.dayTitle,
          false,
          startTime,
          startKey,
        );

        if (sessionId) {
          newSessionId = String(sessionId);
          await saveToStorage(
            STORAGE_KEYS.CURRENT_SESSION_ID,
            newSessionId,
            userId,
          );
          setCurrentSessionId(newSessionId);
          console.info("✓ Session started, ID:", newSessionId);
          metric.count("workout.session_started", 1, {
            attributes: { outcome: "server" },
          });
        } else {
          console.error(
            "startSession resolved without a usable session ID, falling back to local session.",
            { sessionId },
          );
          newSessionId = await queueLocalSession(
            "queued_no_id",
            "⚠ Session queued for sync with local ID (no id returned):",
            generateId("sync"),
          );
          log.error("workout.start_session_no_id");
        }
      } catch (error) {
        console.error("Failed to start session:", error);
        newSessionId = await queueLocalSession(
          "queued_offline",
          "⚠ Session queued for sync with local ID:",
          queueKeyAfter(error, startKey),
        );
      }

      if (untimed) {
        // A backdated start would read as idle, so the inactivity sweep runs from now.
        const now = getLocalISOString();
        await saveToStorage(STORAGE_KEYS.LAST_SET_END_TIME, now, userId);
        setLastSetEndTime(now);
      } else {
        await removeFromStorage(STORAGE_KEYS.LAST_SET_END_TIME, userId);
        setLastSetEndTime(null);
      }
      return newSessionId;
    } catch (error) {
      metric.count("workout.session_start_failed");
      if (isTraineeWriteRefused(error)) throw error;
      // WORKOUT_START_TIME may already be persisted. Leaving it there reports
      // an active workout with no session to log sets into.
      await clearActiveWorkout();
      console.error("Error starting workout:", error);
      captureException(error, { stage: "startWorkout" });
      return null;
    }
  }, [
    workoutStartTime,
    currentSessionId,
    currentDay,
    selectedSplit,
    workoutData,
    saveToStorage,
    removeFromStorage,
    setWorkoutStartTime,
    setUntimedSession,
    setCurrentSessionId,
    setLastSetEndTime,
    updateLastActivityTime,
    addPendingSync,
    canQueueOffline,
    clearActiveWorkout,
    userId,
    STORAGE_KEYS,
    workoutApi,
  ]);
  startWorkoutImplRef.current = startWorkoutImpl;

  const endServerSession = useCallback(
    async (
      sessionId: string,
      auto: boolean,
      endTime: string,
      note: string | undefined,
    ): Promise<void> => {
      const endKey = generateId("sync");
      try {
        await workoutApi.endSession(sessionId, endTime, endKey, note);
        console.info("✓ Session ended");
        metric.count("workout.session_ended", 1, {
          attributes: { outcome: "server", auto },
        });
      } catch (error) {
        console.error("Failed to end session:", error);

        if (isSessionGone(error)) {
          console.warn("⚠ Session doesn't exist anymore, not queuing sync");
          return;
        }

        await addPendingSync({
          type: "endSession",
          syncId: queueKeyAfter(error, endKey),
          data: { sessionId, ...(note && { note }) },
          timestamp: endTime,
        });
        console.warn("⚠ endSession queued for sync");
        metric.count("workout.session_ended", 1, {
          attributes: { outcome: "queued", auto },
        });
      }
    },
    [addPendingSync, workoutApi],
  );

  /** Resolves true when the workout was actually ended, false when it failed. */
  const endWorkout = useCallback(
    async (autoCompleted: boolean = false): Promise<boolean> => {
      try {
        const sessionIdToEnd = currentSessionId;
        const isLocal = isLocalSessionId(sessionIdToEnd);
        // An auto-end fires after the inactivity window, so "now" would count the idle time as training.
        const endTime =
          untimedSession && workoutStartTime
            ? workoutStartTime
            : autoCompleted && lastSetEndTime
              ? lastSetEndTime
              : getLocalISOString();
        const note = STORAGE_KEYS.WORKOUT_NOTE
          ? (await loadFromStorage<string>(STORAGE_KEYS.WORKOUT_NOTE, userId, false))?.trim() ||
            undefined
          : undefined;

        if (isLocal && sessionIdToEnd) {
          // Queued against the local id on purpose: the replay remaps it to the
          // real server id once startSession syncs. Without this marker the
          // session is never ended server-side at all.
          await addPendingSync({
            type: "endSession",
            data: { sessionId: sessionIdToEnd, ...(note && { note }) },
            timestamp: endTime,
          });
          console.warn(
            "⚠ Local session, will be ended when startSession syncs",
          );
          metric.count("workout.session_ended", 1, {
            attributes: { outcome: "local", auto: autoCompleted },
          });
        } else if (sessionIdToEnd) {
          await endServerSession(sessionIdToEnd, autoCompleted, endTime, note);
        }

        // After the session end, not before: a trainee write refused offline
        // throws out of the branches above, and a day locked first would stay
        // locked over a workout that never ended.
        // A workout logged into an earlier week must not count toward this one.
        if (
          untimedSession &&
          workoutStartTime &&
          new Date(workoutStartTime) < weekStart()
        ) {
          const { [currentDay]: _logged, ...rest } = completedDays;
          await saveToStorage(STORAGE_KEYS.COMPLETED_DAYS, rest, userId);
          setCompletedDays(rest);
        } else if (currentDay === CUSTOM_DAY) {
          // A custom day has no plan slot to lock, and its logs must not count toward the week.
          const { [CUSTOM_DAY]: _logged, ...rest } = completedDays;
          await saveToStorage(STORAGE_KEYS.COMPLETED_DAYS, rest, userId);
          setCompletedDays(rest);
        } else {
          await lockDay(currentDay);
        }
        await clearActiveWorkout();
        // A trainer ending a client's workout isn't using their own towel.
        if (canQueueOffline) {
          await countTowelUse(userId);
          void refreshSharedMachines(workoutData);
        }
        if (workoutStartTime) {
          const exercises = Object.values(completedDays[currentDay] ?? {});
          trackWorkoutCompleted(Date.parse(workoutStartTime), {
            sets: exercises.reduce((n, sets) => n + Object.keys(sets).length, 0),
            exercises: exercises.filter((sets) => Object.keys(sets).length > 0).length,
            auto: autoCompleted,
          });
        }

        if (!useManualTime && fetchAnalytics) {
          await fetchAnalytics();
        }

        if (pendingSyncs.length > 0 && syncPendingData) {
          setTimeout(() => syncPendingData(), 1000);
        }

        return true;
      } catch (error) {
        if (isTraineeWriteRefused(error)) {
          // Only a trainer write hits this, and it can never succeed offline.
          // Leaving the session open leaves the trainer's device with a
          // workout it cannot close until the 30-minute sweep.
          await clearActiveWorkout();
          Alert.alert("Workout not ended", error.message);
          return false;
        }
        console.error("Error ending workout:", error);
        captureException(error, { stage: "endWorkout" });
        return false;
      }
    },
    [
      currentDay,
      currentSessionId,
      workoutStartTime,
      untimedSession,
      lastSetEndTime,
      completedDays,
      setCompletedDays,
      saveToStorage,
      userId,
      STORAGE_KEYS,
      pendingSyncs,
      addPendingSync,
      lockDay,
      clearActiveWorkout,
      endServerSession,
      syncPendingData,
      useManualTime,
      fetchAnalytics,
      canQueueOffline,
      workoutData,
    ],
  );

  const saveSetDetails = useCallback(
    async (
      dayNumber: number,
      exerciseIndex: number,
      setIndex: number,
      weight: number,
      reps: number,
      details: SetDetailsOptions = {},
    ): Promise<boolean> => {
      const { drops = [], note = "", isWarmup = false, rir, restoring } = details;
      let optimisticallyCompleted = false;
      try {
        let sessionId = currentSessionId;
        const startingNewSession = !workoutStartTime || !sessionId;
        if (startingNewSession) {
          console.debug("Starting new workout session...");
          sessionId = await startWorkout();
          console.debug("Workout session started, session ID:", sessionId);
        }

        // startWorkout() already stamps activity time when it starts a new
        // session, so avoid writing it twice in the same action.
        if (!startingNewSession) await updateLastActivityTime();

        const stored = completedDays[dayNumber]?.[exerciseIndex]?.[setIndex];
        // A set kept from an earlier session of this day is not a row of this one.
        const previous =
          startingNewSession ||
          !stored ||
          new Date(stored.completedAt) < new Date(workoutStartTime)
            ? undefined
            : stored;
        const original = previous ?? restoring;
        const now = getLocalISOString();
        const untimedAt =
          untimedSession && !startingNewSession ? workoutStartTime : null;
        const setStartTime =
          untimedAt ??
          (original
            ? (original.startedAt ?? original.completedAt)
            : startingNewSession
              ? (sessionStartTimeRef.current ?? now)
              : lastSetEndTime || workoutStartTime || now);
        const setEndTime = untimedAt ?? original?.completedAt ?? now;

        const day = workoutData?.days?.find((d) => d.dayNumber === dayNumber);
        const exercise =
          day?.split?.[selectedSplit ?? ""]?.exercises?.[exerciseIndex];
        const exerciseName = exercise?.name ?? `Exercise ${exerciseIndex}`;
        const primaryMuscles = exercise?.primaryMuscles ?? [];
        const secondaryMuscles = exercise?.secondaryMuscles ?? [];
        const machineName =
          exercise?.selectedMachine ?? exercise?.defaultMachine ?? undefined;

        if (!sessionId) {
          console.error("No session ID available, set not saved");
          log.error("workout.set_without_session");
          Alert.alert(
            "Set not saved",
            "Couldn't start a workout session for this day. Reopen the workout and try again.",
          );
          return false;
        }

        // The edit supersedes any queued copy of this set.
        if (previous)
          await removePendingSyncs?.(
            (sync) =>
              sync.type === "recordSet" &&
              String(sync.data.sessionId) === String(sessionId) &&
              sync.data.exerciseName === exerciseName &&
              sync.data.setIndex === setIndex,
          );

        const newCompleted: CompletedDays = { ...latestCompletedDays.current };
        newCompleted[dayNumber] = { ...newCompleted[dayNumber] };
        newCompleted[dayNumber][exerciseIndex] = {
          ...newCompleted[dayNumber][exerciseIndex],
        };

        newCompleted[dayNumber][exerciseIndex][setIndex] = {
          weight: weight || 0,
          reps: reps || 0,
          ...(drops.length > 0 && { drops }),
          completedAt: setEndTime,
          startedAt: setStartTime,
          note: note || "",
          isWarmup: isWarmup || false,
          rir,
          machineName,
        };
        latestCompletedDays.current = newCompleted;

        const savedLocally = await saveToStorage(
          STORAGE_KEYS.COMPLETED_DAYS,
          newCompleted,
          userId,
        );
        setCompletedDays(newCompleted);
        optimisticallyCompleted = true;
        if (!savedLocally) {
          log.error("workout.set_persist_failed", { dayNumber, setIndex });
          captureException(new Error("Set could not be saved to device storage"), {
            stage: "recordSet",
            dayNumber,
            setIndex,
          });
          Alert.alert(
            "Set may not be saved",
            "This set couldn't be written to this device's storage. It's on screen for now, but may be missing if the app restarts.",
          );
        }

        let recorded = false;
        let setKey = generateId("sync");
        const setParams = {
          exerciseName,
          setIndex,
          startTime: setStartTime,
          endTime: setEndTime,
          weight,
          reps,
          drops,
          note,
          isWarmup,
          rir,
          primaryMuscles,
          secondaryMuscles,
          machineName,
        };
        // The server doesn't know a local_ id. The set waits in the queue
        // until the session start replays and remaps it.
        if (!isLocalSessionId(sessionId)) {
          try {
            if (previous) await replaceSet(workoutApi, sessionId, setParams, setKey);
            else await workoutApi.recordSet(sessionId, setParams, setKey);
            recorded = true;
            console.debug("✓ Set recorded");
            metric.count("workout.set_recorded", 1, {
              attributes: { outcome: "server" },
            });
          } catch (error) {
            console.error("Failed to record set:", error);
            setKey = queueKeyAfter(error, setKey);
          }
        }
        if (!recorded) {
          await addPendingSync({
            type: "recordSet",
            syncId: setKey,
            data: {
              sessionId,
              exerciseName,
              primaryMuscles,
              secondaryMuscles,
              machineName,
              setIndex,
              startTime: setStartTime,
              endTime: setEndTime,
              weight: weight || 0,
              reps: reps || 0,
              drops,
              note: note || "",
              isWarmup: isWarmup || false,
              rir,
              ...(previous && { replacesExisting: true }),
            },
            timestamp: setEndTime,
          });
          console.warn("⚠ Set queued for sync");
          metric.count("workout.set_recorded", 1, {
            attributes: { outcome: "queued" },
          });
        }

        // Real time even when untimed: the stale-session sweep reads it.
        // An edit or restore is not a new set, so it leaves the rest timer alone.
        if (!original) {
          await saveToStorage(STORAGE_KEYS.LAST_SET_END_TIME, now, userId);
          setLastSetEndTime(now);
        }
        return true;
      } catch (error) {
        if (isTraineeWriteRefused(error)) {
          if (optimisticallyCompleted) {
            await saveToStorage(
              STORAGE_KEYS.COMPLETED_DAYS,
              completedDays,
              userId,
            );
            setCompletedDays(completedDays);
          }
          Alert.alert(
            "Set not saved",
            isTraineeWriteRefused(error)
              ? error.message
              : userFacingError(error, "Could not save that set."),
          );
          return false;
        }
        console.error("Error saving set details:", error);
        captureException(error, { stage: "saveSetDetails" });
        throw error;
      }
    },
    [
      currentSessionId,
      workoutStartTime,
      untimedSession,
      lastSetEndTime,
      completedDays,
      setCompletedDays,
      setLastSetEndTime,
      startWorkout,
      updateLastActivityTime,
      addPendingSync,
      saveToStorage,
      workoutData,
      selectedSplit,
      userId,
      STORAGE_KEYS,
      workoutApi,
      removePendingSyncs,
    ],
  );

  const deleteSetDetails = useCallback(
    async (
      dayNumber: number,
      exerciseIndex: number,
      setIndex: number,
    ): Promise<boolean> => {
      try {
        const stored = completedDays[dayNumber]?.[exerciseIndex]?.[setIndex];
        if (!stored) return false;
        const inLiveSession =
          !!workoutStartTime &&
          !(new Date(stored.completedAt) < new Date(workoutStartTime));

        const newCompletedDays: CompletedDays = { ...completedDays };
        newCompletedDays[dayNumber] = { ...newCompletedDays[dayNumber] };
        newCompletedDays[dayNumber][exerciseIndex] = {
          ...newCompletedDays[dayNumber][exerciseIndex],
        };
        delete newCompletedDays[dayNumber][exerciseIndex][setIndex];

        if (
          Object.keys(newCompletedDays[dayNumber][exerciseIndex]).length === 0
        ) {
          delete newCompletedDays[dayNumber][exerciseIndex];
        }

        if (Object.keys(newCompletedDays[dayNumber]).length === 0) {
          delete newCompletedDays[dayNumber];
        }

        // Only the live session can be addressed server-side. A set on a past
        // day, or kept from an earlier session of this day, has no session id here and remains local-only.
        if (currentSessionId && dayNumber === currentDay && inLiveSession) {
          const exerciseName = workoutData?.days?.find(
            (d) => d.dayNumber === dayNumber,
          )?.split?.[selectedSplit ?? ""]?.exercises?.[exerciseIndex]?.name;
          if (exerciseName) {
            await removePendingSyncs?.(
              (sync) =>
                sync.type === "recordSet" &&
                String(sync.data.sessionId) === String(currentSessionId) &&
                sync.data.exerciseName === exerciseName &&
                sync.data.setIndex === setIndex,
            );
            // A local_ session was never on the server, and its queued set is removed above.
            if (!isLocalSessionId(currentSessionId)) {
              try {
                await workoutApi.deleteSet(
                  currentSessionId,
                  exerciseName,
                  setIndex,
                );
              } catch (error) {
                if (!isSessionGone(error)) {
                  console.error("Failed to delete set on the server:", error);
                  captureException(error, { stage: "deleteSetDetails" });
                  Alert.alert(
                    "Set removed here only",
                    "The set was removed from this device but the server still has it. It may reappear after the next sync.",
                  );
                }
              }
            }
          }
        }

        await saveToStorage(
          STORAGE_KEYS.COMPLETED_DAYS,
          newCompletedDays,
          userId,
        );
        setCompletedDays(newCompletedDays);
        return true;
      } catch (error) {
        console.error("Error deleting set details:", error);
        captureException(error, { stage: "deleteSetDetails" });
        return false;
      }
    },
    [
      completedDays,
      setCompletedDays,
      saveToStorage,
      userId,
      STORAGE_KEYS,
      currentSessionId,
      workoutStartTime,
      currentDay,
      workoutData,
      selectedSplit,
      workoutApi,
      removePendingSyncs,
    ],
  );

  return useMemo(
    () => ({
      updateLastActivityTime,
      clearActiveWorkout,
      startWorkout,
      endWorkout,
      saveSetDetails,
      deleteSetDetails,
    }),
    [
      updateLastActivityTime,
      clearActiveWorkout,
      startWorkout,
      endWorkout,
      saveSetDetails,
      deleteSetDetails,
    ],
  );
};
