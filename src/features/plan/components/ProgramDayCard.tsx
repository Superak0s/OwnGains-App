import React from "react";
import { View, TouchableOpacity } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { ExercisePictureRow } from "@shared/components/ExercisePicture";
import { Icon } from "@shared/components/Icon";
import { MuscleTags } from "@shared/components/MuscleTags";
import type { Styles } from "../PlanScreen";
import type { WdDay } from "../types";
import {
  getDayExerciseList,
  getDayLabelAndTitle,
  getSplitEntries,
} from "@shared/components/ProgramDayCardBase";

// Past this many splits the columns leave no room for a name beside them.
const MAX_INLINE_SPLITS = 2;

const repsText = (reps: string | undefined): string => {
  const text = String(reps ?? "").trim();
  return Number(text) === 0 ? "" : text;
};

interface ProgramDayCardProps {
  readonly day: WdDay;
  readonly dayIdx: number;
  readonly displayNumber?: number;
  readonly selectedProgram: string | null;
  readonly isHidden: boolean;
  readonly styles: Styles;
  readonly onToggleHidden: (dayIdx: number) => void;
}

export function ProgramDayCard({
  day,
  dayIdx,
  displayNumber,
  selectedProgram,
  isHidden,
  styles,
  onToggleHidden,
}: ProgramDayCardProps): React.JSX.Element {
  const exercises = getDayExerciseList(day, selectedProgram);
  const { dayLabel, dayTitle } = getDayLabelAndTitle(day, dayIdx, displayNumber);
  const handleToggleHidden = () => onToggleHidden(dayIdx);

  const splits = [
    ...new Set(
      exercises.flatMap((e) =>
        getSplitEntries(e, selectedProgram).map(([split]) => split),
      ),
    ),
  ];
  const hasReps = exercises.some((e) => repsText(e.reps));
  const stacked = splits.length > MAX_INLINE_SPLITS;

  return (
    <View style={styles.programDay}>
      <View style={styles.programDayHeader}>
        <View style={styles.programDayHeading}>
          {!!dayTitle && <Text style={styles.programDayNumber}>{dayLabel}</Text>}
          <Text style={styles.programDayTitle} numberOfLines={2}>
            {dayTitle || dayLabel}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.programDayToggle}
          onPress={handleToggleHidden}
          accessibilityRole='button'
          accessibilityLabel={`${isHidden ? "Show" : "Hide"} exercises for ${dayTitle || dayLabel}`}
          accessibilityState={{ expanded: !isHidden }}
        >
          <Icon name={isHidden ? "chevronRight" : "chevronDown"} />
        </TouchableOpacity>
      </View>

      {!isHidden && exercises.length === 0 && (
        <Text style={styles.emptyDayText}>No exercises yet.</Text>
      )}
      {!isHidden && exercises.length > 0 && (
        <View style={styles.programColumnHeads}>
          {splits.map((split) => (
            <Text
              key={split}
              style={[styles.programColumnHead, styles.programCell]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              {selectedProgram ? "Sets" : split}
            </Text>
          ))}
          {hasReps && (
            <Text
              style={[
                styles.programColumnHead,
                styles.programCell,
                styles.programRepsCell,
              ]}
              maxFontSizeMultiplier={1.2}
            >
              Reps
            </Text>
          )}
        </View>
      )}
      {!isHidden &&
        exercises.map((exercise, exIdx) => {
          const sets = Object.fromEntries(
            getSplitEntries(exercise, selectedProgram),
          );
          const reps = repsText(exercise.reps);
          return (
            <View
              key={`${exercise.name ?? ""}-${exIdx}`}
              style={[
                styles.programExerciseRow,
                stacked && styles.programExerciseRowStacked,
              ]}
            >
              <View
                style={[
                  styles.programExerciseMain,
                  stacked && styles.programExerciseMainStacked,
                ]}
              >
                <ExercisePictureRow name={exercise.name ?? ""}>
                  <Text style={styles.programExerciseName}>
                    {exercise.name ?? `Exercise ${exIdx + 1}`}
                  </Text>
                  <MuscleTags
                    primaryMuscles={exercise.primaryMuscles}
                    secondaryMuscles={exercise.secondaryMuscles}
                  />
                </ExercisePictureRow>
              </View>
              <View style={styles.programCells}>
                {splits.map((split) => (
                  <Figure
                    key={split}
                    style={[
                      styles.programFigure,
                      styles.programCell,
                      !sets[split] && styles.programFigureZero,
                    ]}
                    maxFontSizeMultiplier={1.2}
                    accessibilityLabel={`${sets[split] ?? 0} sets, ${split}`}
                  >
                    {sets[split] ?? 0}
                  </Figure>
                ))}
                {hasReps && (
                  <Figure
                    style={[
                      styles.programFigure,
                      styles.programCell,
                      styles.programRepsCell,
                    ]}
                    maxFontSizeMultiplier={1.2}
                    accessibilityLabel={reps ? `${reps} reps` : undefined}
                  >
                    {reps}
                  </Figure>
                )}
              </View>
            </View>
          );
        })}
    </View>
  );
}
