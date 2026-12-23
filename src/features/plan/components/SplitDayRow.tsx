import React, { useEffect, useRef, useState } from "react";
import { View, TouchableOpacity } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { ExercisePicture } from "@shared/components/ExercisePicture";
import { Icon } from "@shared/components/Icon";
import { Button } from "@shared/components/ui";
import type { ThemeColors } from "@shared/context/ThemeContext";
import { SuggestionsBox } from "@shared/components/SuggestionsBox";
import type { CanonicalExercise } from "@utils/exerciseDb";
import type { Styles } from "../PlanScreen";
import type { SplitDayDraft } from "../types";
import { ExercisePickerModal } from "./ExercisePickerModal";
import { suggestDayTitles } from "../utils/dayTitle";
import { DEFAULT_SETS, normalizeReps } from "../utils/splitDraft";

interface SplitDayRowProps {
  readonly index: number;
  readonly day: SplitDayDraft;
  readonly canRemove: boolean;
  readonly isExpanded: boolean;
  readonly titleSuggestions: readonly string[];
  readonly colors: ThemeColors;
  readonly styles: Styles;
  readonly onToggleExpand: (idx: number) => void;
  readonly onChangeTitle: (idx: number, value: string) => void;
  readonly onAddExercise: (idx: number, exercise: CanonicalExercise) => void;
  readonly onChangeExerciseSets: (
    idx: number,
    exIdx: number,
    value: string,
  ) => void;
  readonly onChangeExerciseReps: (
    idx: number,
    exIdx: number,
    value: string,
  ) => void;
  readonly onRemoveExercise: (idx: number, exIdx: number) => void;
  readonly onRemove: (idx: number) => void;
}

export function SplitDayRow({
  index,
  day,
  canRemove,
  isExpanded,
  titleSuggestions,
  colors,
  styles,
  onToggleExpand,
  onChangeTitle,
  onAddExercise,
  onChangeExerciseSets,
  onChangeExerciseReps,
  onRemoveExercise,
  onRemove,
}: SplitDayRowProps): React.JSX.Element {
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const handleToggleExpand = () => onToggleExpand(index);
  const handleRemove = () => onRemove(index);
  const handleTitleChange = (v: string) => onChangeTitle(index, v);
  // Delayed so a tap on a suggestion lands before the box closes. Cleared on
  // unmount because "Remove day" tears the row down mid-delay.
  const titleBlurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (titleBlurTimer.current) clearTimeout(titleBlurTimer.current);
    },
    [],
  );
  const handleTitleBlur = () => {
    titleBlurTimer.current = setTimeout(() => setIsTitleFocused(false), 150);
  };
  const handleTitleFocus = () => setIsTitleFocused(true);
  const handlePickExercise = (exercise: CanonicalExercise) =>
    onAddExercise(index, exercise);
  const openPicker = () => setIsPickerOpen(true);
  const closePicker = () => setIsPickerOpen(false);

  const typedTitle = day.dayTitle.trim().toLowerCase();
  const muscleTitles = isExpanded ? suggestDayTitles(day.exercises) : [];
  const matchingTitles = [
    ...new Set([
      ...muscleTitles,
      ...titleSuggestions.filter((t) => t.toLowerCase().includes(typedTitle)),
    ]),
  ].filter((t) => t.toLowerCase() !== typedTitle);

  return (
    <View style={styles.splitDayBlock}>
      <TouchableOpacity
        style={styles.splitDayHeader}
        onPress={handleToggleExpand}
        accessibilityRole='button'
        accessibilityLabel={`${isExpanded ? "Collapse" : "Expand"} ${
          day.dayTitle.trim() || `Day ${index + 1}`
        }, ${day.exercises.length} exercise${
          day.exercises.length === 1 ? "" : "s"
        }`}
        accessibilityState={{ expanded: isExpanded }}
      >
        <Icon name={isExpanded ? "chevronDown" : "chevronRight"} />
        <Text style={styles.splitDayHeaderTitle} numberOfLines={1}>
          {day.dayTitle.trim() || `Day ${index + 1}`}
        </Text>
        <Text style={styles.splitDayHeaderMeta}>
          {day.exercises.length} exercise
          {day.exercises.length === 1 ? "" : "s"}
        </Text>
      </TouchableOpacity>

      {isExpanded && (
        <View style={styles.splitDayBody}>
          <View style={styles.splitDayTitleRow}>
            <Text style={styles.editFieldLabel}>Day {index + 1} title</Text>
            {canRemove && (
              <TouchableOpacity
                onPress={handleRemove}
                hitSlop={14}
                accessibilityRole='button'
                accessibilityLabel={`Remove ${
                  day.dayTitle.trim() || `day ${index + 1}`
                }`}
              >
                <Text style={styles.removeDayText}>Remove day</Text>
              </TouchableOpacity>
            )}
          </View>
          <TextInput
            style={styles.editInput}
            value={day.dayTitle}
            onChangeText={handleTitleChange}
            onFocus={handleTitleFocus}
            onBlur={handleTitleBlur}
            placeholder={`e.g. ${muscleTitles[0] ?? "Push Day"}`}
            placeholderTextColor={colors.textMuted}
          />
          {isTitleFocused && matchingTitles.length > 0 && (
            <SuggestionsBox
              items={matchingTitles.slice(0, 5).map((t) => ({ label: t }))}
              onSelect={handleTitleChange}
            />
          )}

          <Text style={styles.editFieldLabel}>Exercises</Text>
          {day.exercises.length > 0 && (
            <>
              <Text style={styles.editFieldHint}>
                Set to 0 to drop an exercise from this split. Reps can be a
                range like 8-12, or left blank.
              </Text>
              <View style={styles.editExerciseRow}>
                <View style={styles.editExerciseName} />
                <Text style={[styles.editColumnHead, styles.editSetsColumn]}>
                  Sets
                </Text>
                <Text style={[styles.editColumnHead, styles.editRepsColumn]}>
                  Reps
                </Text>
                <View style={{ width: styles.editRemoveExercise.width }} />
              </View>
            </>
          )}
          {day.exercises.map((exercise, exIdx) => (
            <View
              key={`${exercise.exerciseId}-${exercise.name}`}
              style={styles.editExerciseRow}
            >
              <ExercisePicture name={exercise.name} />
              <Text style={styles.editExerciseName}>{exercise.name}</Text>
              <TextInput
                style={[
                  styles.editInput,
                  styles.editSetInput,
                  styles.editSetsColumn,
                ]}
                value={exercise.sets}
                onChangeText={(v) => onChangeExerciseSets(index, exIdx, v)}
                onBlur={() =>
                  onChangeExerciseSets(
                    index,
                    exIdx,
                    exercise.sets.trim() === ""
                      ? String(DEFAULT_SETS)
                      : exercise.sets,
                  )
                }
                keyboardType='number-pad'
                maxLength={2}
                accessibilityLabel={`Sets for ${exercise.name}`}
              />
              <TextInput
                style={[
                  styles.editInput,
                  styles.editSetInput,
                  styles.editRepsColumn,
                ]}
                value={exercise.reps}
                onChangeText={(v) => onChangeExerciseReps(index, exIdx, v)}
                onBlur={() =>
                  onChangeExerciseReps(index, exIdx, normalizeReps(exercise.reps))
                }
                placeholder='reps'
                placeholderTextColor={colors.textMuted}
                maxLength={7}
                accessibilityLabel={`Reps for ${exercise.name}`}
              />
              <TouchableOpacity
                style={styles.editRemoveExercise}
                onPress={() => onRemoveExercise(index, exIdx)}
                hitSlop={{ left: 4, right: 8 }}
                accessibilityRole='button'
                accessibilityLabel={`Remove ${exercise.name}`}
              >
                <Icon name='close' size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          ))}
          <Button
            label='Add exercise'
            variant='quiet'
            onPress={openPicker}
          />
        </View>
      )}

      {isPickerOpen && (
        <ExercisePickerModal
          visible
          onClose={closePicker}
          onSelect={handlePickExercise}
          existingNames={day.exercises.map((e) => e.name)}
        />
      )}
    </View>
  );
}
