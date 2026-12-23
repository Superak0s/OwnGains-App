import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { TouchableOpacity, StyleSheet, View } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { Button, radius, space } from "@shared/components/ui";
import ModalSheet from "@shared/components/ModalSheet";
import { ExercisePictureRow } from "@shared/components/ExercisePicture";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import {
  filterExercises,
  muscleLabel,
  type CanonicalExercise,
} from "@utils/exerciseDb";
import { MuscleChips } from "./MuscleChips";

const RESULT_LIMIT = 40;

interface ExercisePickerModalProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onSelect: (exercise: CanonicalExercise) => void;
  readonly existingNames?: readonly string[];
}

export function ExercisePickerModal({
  visible,
  onClose,
  onSelect,
  existingNames = [],
}: ExercisePickerModalProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState("");
  const [included, setIncluded] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);

  const alreadyAdded = useMemo(
    () => new Set(existingNames.map((n) => n.trim().toLowerCase())),
    [existingNames],
  );

  const toggleMuscle = (muscle: string) => {
    if (included.includes(muscle)) {
      setIncluded((prev) => prev.filter((m) => m !== muscle));
      setExcluded((prev) => [...prev, muscle]);
    } else if (excluded.includes(muscle)) {
      setExcluded((prev) => prev.filter((m) => m !== muscle));
    } else {
      setIncluded((prev) => [...prev, muscle]);
    }
  };

  // The database scan runs on every keystroke. Deferring it lets the typed
  // character paint first.
  const deferredQuery = useDeferredValue(query);
  const results = useMemo(
    () =>
      filterExercises({
        query: deferredQuery,
        include: included,
        exclude: excluded,
        // One over the limit, so "there are more" is distinguishable from
        // "there are exactly this many".
        limit: RESULT_LIMIT + 1,
      }),
    [deferredQuery, included, excluded],
  );
  const shown = results.slice(0, RESULT_LIMIT);

  const hasFilters = !!query || included.length > 0 || excluded.length > 0;

  const clearFilters = () => {
    setQuery("");
    setIncluded([]);
    setExcluded([]);
  };

  // Filters are per-visit: carrying them into the next day's picker silently
  // hid most of the database.
  useEffect(() => {
    if (!visible) clearFilters();
  }, [visible]);

  const handleSelect = (exercise: CanonicalExercise) => {
    onSelect(exercise);
    onClose();
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Pick an exercise"
      subtitle="Tap a muscle to require it, again to exclude it, once more to clear it"
      showConfirmButton={false}
      cancelText="Close"
      scrollable
      fullHeight
    >
      <TextInput
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        placeholder="Search exercises"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Search exercises"
        autoCorrect={false}
      />

      <MuscleChips
        included={included}
        excluded={excluded}
        onToggle={toggleMuscle}
      />

      {results.length === 0 ? (
        <>
          <Text style={styles.empty}>No exercises match those filters.</Text>
          {hasFilters && (
            <Button
              label="Clear filters"
              variant="quiet"
              style={styles.clearFilters}
              accessibilityLabel="Clear all filters"
              onPress={clearFilters}
            />
          )}
        </>
      ) : (
        shown.map((exercise) => {
          const isDuplicate = alreadyAdded.has(exercise.name.toLowerCase());
          return (
          <ExercisePictureRow key={exercise.id} name={exercise.name}>
            <TouchableOpacity
              style={styles.result}
              accessibilityRole='button'
              accessibilityLabel={`${exercise.name}${isDuplicate ? ", already in this day" : ""}`}
              accessibilityState={{ disabled: isDuplicate }}
              disabled={isDuplicate}
              onPress={() => handleSelect(exercise)}
            >
              <View style={styles.resultText}>
                <Text style={styles.resultName}>{exercise.name}</Text>
                {isDuplicate && (
                  <Text style={styles.duplicate}>Already in this day</Text>
                )}
                <Text style={styles.resultMeta}>
                  {[
                    muscleLabel(exercise.primaryMuscles, exercise.secondaryMuscles),
                    exercise.equipment,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </Text>
              </View>
            </TouchableOpacity>
          </ExercisePictureRow>
          );
        })
      )}
      {results.length > RESULT_LIMIT && (
        <Text style={styles.empty}>Refine your search to see more.</Text>
      )}
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    search: {
      minHeight: 44,
      backgroundColor: colors.inputBackground,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      fontSize: 16,
      color: colors.textPrimary,
    },
    result: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      paddingVertical: space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    resultText: { flex: 1 },
    resultName: { fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    resultMeta: { fontSize: 14, color: colors.textMuted },
    duplicate: { fontSize: 14, color: colors.warning },
    empty: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: "center",
      marginTop: space.lg,
    },
    clearFilters: { alignSelf: "center", marginTop: space.md },
  });
