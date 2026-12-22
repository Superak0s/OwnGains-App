import React, { useState } from "react";
import { View, TouchableOpacity } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type { PartnerProgress } from "@shared/context/hooks/useJointSession";
import { normalizeExerciseName } from "@utils/exerciseMatching";
import { MuscleTags } from "@shared/components/MuscleTags";
import { ExercisePicture } from "@shared/components/ExercisePicture";
import type { MachineMeta, SetDetail } from "@shared/types";
import { activeMachine, kgToDisplay } from "../utils";
import type { makeStyles } from "../WorkoutScreen";
import {
  PartnerExercisePill,
  PartnerExerciseMatchBadge,
  PriorityMuscleGroupBadge,
} from "./PartnerBadges";

type PartnerMatchInfo = {
  partnerMatchesByName: boolean;
  partnerOnThis: boolean;
  partnerSetCount: number | null;
};

function getPartnerMatchInfo(
  isInJointSession: boolean,
  partnerNameSet: Set<string>,
  partnerProgress: PartnerProgress | null,
  partnerParticipant:
    | { exerciseNames?: Array<string | { name: string; sets?: number }> }
    | null
    | undefined,
  exerciseNameLower: string,
): PartnerMatchInfo {
  const partnerMatchesByName =
    isInJointSession && partnerNameSet.has(exerciseNameLower);
  const partnerActiveExercise = partnerProgress?.exerciseName ?? undefined;
  const partnerActiveNameLower = partnerActiveExercise
    ? normalizeExerciseName(partnerActiveExercise)
    : undefined;
  const partnerOnThis =
    isInJointSession &&
    !!partnerActiveNameLower &&
    partnerMatchesByName &&
    partnerActiveNameLower === exerciseNameLower;

  let partnerSetCount: number | null = null;
  if (partnerMatchesByName) {
    const entry = (partnerParticipant?.exerciseNames ?? []).find(
      (e) =>
        (typeof e === "string" ? e : e.name).trim().toLowerCase() ===
        exerciseNameLower,
    );
    partnerSetCount = typeof entry === "object" ? (entry?.sets ?? null) : null;
  }

  return { partnerMatchesByName, partnerOnThis, partnerSetCount };
}

// partnerProgress/partnerCompletedSets get a new reference on every joint-session
// websocket message, so a shallow-compare memo would re-render every card on every
// partner rep. The comparator below re-derives this card's partner state instead.

type ExerciseCardStyles = ReturnType<typeof makeStyles>;

type ExerciseCardProps = {
  exercise: {
    name: string;
    sets: number;
    reps?: string;
    primaryMuscles?: string[];
    secondaryMuscles?: string[];
    machines?: string[];
    selectedMachine?: string;
    defaultMachine?: string;
    machineMeta?: Record<string, MachineMeta>;
  };
  exerciseIndex: number;
  priorityMuscle?: string;
  currentDay: number;
  isCurrentDayLocked: boolean;
  colors: ThemeColors;
  styles: ExerciseCardStyles;
  weightUnit: "kg" | "lbs";
  isInJointSession: boolean;
  partnerNameSet: Set<string>;
  partnerProgress: PartnerProgress | null;
  partnerParticipant:
    | { exerciseNames?: Array<string | { name: string; sets?: number }> }
    | null
    | undefined;
  partnerCompletedSets: Array<{ exerciseName?: string; setIndex: number }>;
  partnerUsername: string;
  getExerciseCompletedSets: (
    currentDay: number,
    exerciseIndex: number,
  ) => unknown;
  isSetComplete: (
    currentDay: number,
    exerciseIndex: number,
    setIndex: number,
  ) => boolean;
  getSetDetails: (
    currentDay: number,
    exerciseIndex: number,
    setIndex: number,
  ) => unknown;
  isAssistedExercise: (name: string) => boolean;
  onEditExerciseName: (exerciseIndex: number) => void;
  onOpenMachines: (exerciseIndex: number) => void;
  onOpenExerciseSettings: (exerciseIndex: number) => void;
  onSetPress: (exerciseIndex: number, setIndex: number) => void;
  onQuickAddSet: (exerciseIndex: number) => void;
  onAddMultipleSets: (exerciseIndex: number) => void;
};

function partnerSetIndicesFor(
  sets: ExerciseCardProps["partnerCompletedSets"],
  exerciseNameLower: string,
): number[] {
  return sets
    .filter(
      (s) =>
        (s.exerciseName ? normalizeExerciseName(s.exerciseName) : undefined) ===
        exerciseNameLower,
    )
    .map((s) => s.setIndex);
}

const PARTNER_LIVE_KEYS = new Set(["partnerProgress", "partnerCompletedSets"]);

// The icon buttons are visually small but must still clear Android's 48dp
// minimum touch target.
const ICON_HIT_SLOP = { top: 14, bottom: 14, left: 14, right: 14 };

const SETS_PER_ROW = 5;
export const SET_GAP = 8;

function setAccessibilityLabel(
  setIndex: number,
  done: boolean,
  detail: SetDetail | null,
  weightUnit: "kg" | "lbs",
  partnerDone: boolean,
): string {
  const parts = [
    detail?.isWarmup ? `Warm-up set ${setIndex + 1}` : `Set ${setIndex + 1}`,
  ];
  if (done && detail) {
    const load = detail.weight
      ? `${kgToDisplay(detail.weight, weightUnit)} ${weightUnit}`
      : "bodyweight";
    parts.push(`completed, ${load} for ${detail.reps || 0} reps`);
    if (detail.drops?.length)
      parts.push(`drop set, ${detail.drops.length} ${detail.drops.length === 1 ? "drop" : "drops"}`);
    if (detail.note) parts.push("has a note");
  } else if (done) {
    parts.push("completed");
  } else {
    parts.push("not logged");
  }
  if (partnerDone) parts.push("partner completed this set");
  return parts.join(", ");
}

function exerciseCardPropsAreEqual(
  prev: Readonly<ExerciseCardProps>,
  next: Readonly<ExerciseCardProps>,
): boolean {
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  for (const key of keys) {
    if (PARTNER_LIVE_KEYS.has(key)) continue;
    if (
      prev[key as keyof ExerciseCardProps] !==
      next[key as keyof ExerciseCardProps]
    )
      return false;
  }

  if (
    prev.partnerProgress === next.partnerProgress &&
    prev.partnerCompletedSets === next.partnerCompletedSets
  ) {
    return true;
  }

  const exerciseNameLower = next.exercise.name
    ? normalizeExerciseName(next.exercise.name)
    : "";
  const prevMatch = getPartnerMatchInfo(
    prev.isInJointSession,
    prev.partnerNameSet,
    prev.partnerProgress,
    prev.partnerParticipant,
    exerciseNameLower,
  );
  const nextMatch = getPartnerMatchInfo(
    next.isInJointSession,
    next.partnerNameSet,
    next.partnerProgress,
    next.partnerParticipant,
    exerciseNameLower,
  );
  if (
    prevMatch.partnerOnThis !== nextMatch.partnerOnThis ||
    prevMatch.partnerMatchesByName !== nextMatch.partnerMatchesByName ||
    prevMatch.partnerSetCount !== nextMatch.partnerSetCount ||
    prev.partnerProgress?.setIndex !== next.partnerProgress?.setIndex
  ) {
    return false;
  }

  const setsKey = (sets: ExerciseCardProps["partnerCompletedSets"]) =>
    partnerSetIndicesFor(sets, exerciseNameLower)
      .sort((a, b) => a - b)
      .join(",");

  return (
    setsKey(prev.partnerCompletedSets) === setsKey(next.partnerCompletedSets)
  );
}

export const ExerciseCard = React.memo(function ExerciseCard({
  exercise,
  exerciseIndex,
  priorityMuscle,
  currentDay,
  isCurrentDayLocked,
  colors,
  styles,
  weightUnit,
  isInJointSession,
  partnerNameSet,
  partnerProgress,
  partnerParticipant,
  partnerCompletedSets,
  partnerUsername,
  getExerciseCompletedSets,
  isSetComplete,
  getSetDetails,
  isAssistedExercise,
  onEditExerciseName,
  onOpenMachines,
  onOpenExerciseSettings,
  onSetPress,
  onQuickAddSet,
  onAddMultipleSets,
}: Readonly<ExerciseCardProps>) {
  const completedSets = getExerciseCompletedSets(
    currentDay,
    exerciseIndex,
  ) as number;
  const allDone = completedSets === exercise.sets;
  const isAssisted = isAssistedExercise(exercise.name);
  const machine = activeMachine(exercise);
  const machinePin = machine ? exercise.machineMeta?.[machine]?.pin : undefined;
  const exerciseNameLower = exercise.name
    ? normalizeExerciseName(exercise.name)
    : "";
  const { partnerMatchesByName, partnerOnThis, partnerSetCount } =
    getPartnerMatchInfo(
      isInJointSession,
      partnerNameSet,
      partnerProgress,
      partnerParticipant,
      exerciseNameLower,
    );
  const partnerDoneSetIndices = new Set(
    isInJointSession
      ? partnerSetIndicesFor(partnerCompletedSets, exerciseNameLower)
      : [],
  );
  const nextSetIndex = Array.from({ length: exercise.sets }, (_, i) => i).find(
    (i) => !isSetComplete(currentDay, exerciseIndex, i),
  );

  const [gridWidth, setGridWidth] = useState(0);
  const tileWidth = Math.floor(
    (gridWidth - SET_GAP * (SETS_PER_ROW - 1)) / SETS_PER_ROW,
  );
  const tileSize = gridWidth > 0 && { width: tileWidth, height: tileWidth };

  return (
    <View style={styles.exerciseCard}>
      {partnerOnThis && <PartnerExercisePill username={partnerUsername} />}
      {partnerMatchesByName && !partnerOnThis && (
        <PartnerExerciseMatchBadge
          partnerSets={partnerSetCount}
          mySets={exercise.sets}
        />
      )}
      {priorityMuscle && (
        <PriorityMuscleGroupBadge muscleGroup={priorityMuscle} />
      )}

      <View style={styles.exerciseHeader}>
        <View style={styles.exerciseTitle}>
          <ExercisePicture name={exercise.name} enlargeable />
          <Text
            numberOfLines={2}
            style={[styles.exerciseName, allDone && styles.exerciseNameComplete]}
          >
            {exercise.name}
            {isAssisted && <Text style={styles.muscleGroup}>, assisted</Text>}
          </Text>
        </View>
        <Figure style={styles.exerciseProgressText}>
          {completedSets}/{exercise.sets}
        </Figure>
        {!isCurrentDayLocked && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Rename exercise"
            hitSlop={ICON_HIT_SLOP}
            onPress={() => onEditExerciseName(exerciseIndex)}
          >
            <Icon name="edit" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        {!isCurrentDayLocked && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Exercise and machine settings"
            hitSlop={ICON_HIT_SLOP}
            onPress={() => onOpenExerciseSettings(exerciseIndex)}
          >
            <Icon name="settings" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      {!isCurrentDayLocked && machine && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Change machine, currently ${machine}`}
          onPress={() => onOpenMachines(exerciseIndex)}
          style={styles.machineButton}
        >
          <Text style={styles.machineButtonText} numberOfLines={1}>
            {machine}
            {machinePin === undefined ? "" : `, pin ${machinePin}`}
          </Text>
          <Icon name="chevronDown" size={16} color={colors.accent} />
        </TouchableOpacity>
      )}
      <MuscleTags
        primaryMuscles={exercise.primaryMuscles}
        secondaryMuscles={exercise.secondaryMuscles}
      />

      <View
        style={styles.setsContainer}
        onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}
      >
        {Array.from({ length: exercise.sets }, (_, setIndex) => {
          const done = isSetComplete(currentDay, exerciseIndex, setIndex);
          if (isCurrentDayLocked && !done) return null;
          const setDetails = getSetDetails(
            currentDay,
            exerciseIndex,
            setIndex,
          ) as SetDetail | null;
          const partnerDoneThisSet = partnerDoneSetIndices.has(setIndex);
          const partnerOnSet =
            partnerOnThis && partnerProgress?.setIndex === setIndex;
          const isNext = setIndex === nextSetIndex && completedSets > 0;
          const isWarmup = !!setDetails?.isWarmup;
          const onAccent = done && !isWarmup && !isCurrentDayLocked;
          const inkColor = onAccent ? colors.textOnAccent : colors.textPrimary;
          const detailLines =
            done && setDetails
              ? [
                  setDetails.weight
                    ? `${kgToDisplay(setDetails.weight, weightUnit)} ${weightUnit}`
                    : "BW",
                  `×${setDetails.reps || 0}`,
                ]
              : !done && exercise.reps
                ? [`×${exercise.reps}`]
                : [];
          return (
            <TouchableOpacity
              key={`${exercise.name || exerciseIndex}-set-${setIndex}`}
              style={[
                styles.setTile,
                tileSize,
                isNext && styles.setTileNext,
                done && styles.setTileDone,
                done && isCurrentDayLocked && styles.setTileLocked,
                isWarmup && styles.setTileWarmup,
                partnerDoneThisSet && styles.setTilePartnerDone,
                partnerOnSet && styles.setTilePartner,
              ]}
              onPress={() => onSetPress(exerciseIndex, setIndex)}
              activeOpacity={isCurrentDayLocked ? 1 : 0.7}
              disabled={isCurrentDayLocked && !done}
              accessibilityRole="button"
              accessibilityLabel={setAccessibilityLabel(
                setIndex,
                done,
                setDetails,
                weightUnit,
                partnerDoneThisSet,
              )}
              accessibilityState={{ disabled: isCurrentDayLocked && !done }}
            >
              <Figure
                maxFontSizeMultiplier={1.3}
                style={[
                  styles.setNumber,
                  isNext && styles.setNumberNext,
                  detailLines.length > 0 && styles.setNumberSmall,
                  done && { color: inkColor },
                ]}
              >
                {isWarmup ? `W${setIndex + 1}` : setIndex + 1}
              </Figure>
              {detailLines.map((line) => (
                <Figure
                  key={line}
                  style={[styles.setDetail, done && { color: inkColor }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  maxFontSizeMultiplier={1.3}
                >
                  {line}
                </Figure>
              ))}
              {partnerOnSet && <View style={styles.partnerSetDot} />}
              {done && !!setDetails?.note && (
                <View style={styles.setNote}>
                  <Icon name="note" size={12} color={inkColor} />
                </View>
              )}
              {partnerDoneThisSet && (
                <View style={styles.setPartnerIcon}>
                  <Icon
                    name="people"
                    size={12}
                    color={onAccent ? inkColor : colors.info}
                  />
                </View>
              )}
              {done && (
                <View style={styles.setCheck}>
                  <Icon name="check" size={12} color={colors.textOnAccent} />
                </View>
              )}
            </TouchableOpacity>
          );
        })}
        {!isCurrentDayLocked && (
          <TouchableOpacity
            style={[styles.setTile, styles.addSetTile, tileSize]}
            accessibilityRole="button"
            accessibilityLabel="Add a set"
            accessibilityHint="Long press to add or remove sets"
            onPress={() => onQuickAddSet(exerciseIndex)}
            onLongPress={() => onAddMultipleSets(exerciseIndex)}
          >
            <Icon name="plus" size={28} color={colors.accent} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}, exerciseCardPropsAreEqual);
