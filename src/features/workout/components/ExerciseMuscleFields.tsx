import React from "react";
import {
  View,
  TouchableOpacity,
  ScrollView,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { Text } from "@shared/components/Text";
import { Chip, useUi } from "@shared/components/ui";
import { Icon } from "@shared/components/Icon";
import { muscleLabel, parseMuscleList } from "@utils/exerciseDb";
import { suggestMuscles } from "@utils/exerciseMatching";
import { BROWSE_MUSCLES, muscleDisplayName } from "../utils";
import { MuscleInput } from "./MuscleInput";
import type { makeStyles } from "../WorkoutScreen";

type Styles = ReturnType<typeof makeStyles>;

type MuscleBrowseChipsProps = {
  readonly value: string | null;
  readonly onChange: (muscle: string | null) => void;
  readonly style?: StyleProp<ViewStyle>;
  readonly labelStyle: StyleProp<TextStyle>;
};

export function MuscleBrowseChips({
  value,
  onChange,
  style,
  labelStyle,
}: MuscleBrowseChipsProps): React.JSX.Element {
  const { ui } = useUi();
  return (
    <View style={style}>
      <Text style={labelStyle}>Browse by muscle</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps='handled'
        contentContainerStyle={ui.chipRow}
        accessibilityRole='radiogroup'
      >
        {BROWSE_MUSCLES.map((muscle) => {
          const selected = value === muscle;
          const label = muscleDisplayName(muscle);
          return (
            <Chip
              key={muscle}
              label={label}
              selected={selected}
              accessibilityRole='radio'
              accessibilityLabel={`${label} exercises`}
              onPress={() => onChange(selected ? null : muscle)}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Whether the open muscle fields show a correction, which outranks the exercise suggestion lists. */
export function hasMuscleCorrection(
  expanded: boolean,
  primary: string,
  secondary: string,
  allMuscleGroups: string[],
): boolean {
  return (
    expanded &&
    (suggestMuscles(primary, allMuscleGroups).length > 0 ||
      suggestMuscles(secondary, allMuscleGroups).length > 0)
  );
}

type AdvancedMusclesProps = {
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly primary: string;
  readonly secondary: string;
  readonly onPrimaryChange: (text: string) => void;
  readonly onSecondaryChange: (text: string) => void;
  readonly allMuscleGroups: string[];
  readonly styles: Styles;
};

export function AdvancedMuscles({
  expanded,
  onToggle,
  primary,
  secondary,
  onPrimaryChange,
  onSecondaryChange,
  allMuscleGroups,
  styles,
}: AdvancedMusclesProps): React.JSX.Element {
  const { colors } = useUi();
  return (
    <>
      <TouchableOpacity
        style={styles.advancedToggle}
        accessibilityRole='button'
        accessibilityLabel='Advanced: muscles worked'
        accessibilityState={{ expanded }}
        onPress={onToggle}
      >
        <View style={styles.advancedToggleBody}>
          <Text style={styles.advancedToggleTitle}>Advanced</Text>
          <Text style={styles.advancedToggleSummary} numberOfLines={1}>
            {muscleLabel(parseMuscleList(primary), parseMuscleList(secondary)) ||
              "No muscles set"}
          </Text>
        </View>
        <Icon
          name={expanded ? "chevronUp" : "chevronDown"}
          size={20}
          color={colors.textMuted}
        />
      </TouchableOpacity>
      {expanded && (
        <>
          <MuscleInput
            label='Primary muscles'
            placeholder='e.g., Chest, Triceps'
            value={primary}
            onChange={onPrimaryChange}
            allMuscleGroups={allMuscleGroups}
            showSuggestions
            styles={styles}
          />
          <MuscleInput
            label='Secondary muscles (optional)'
            placeholder='e.g., Shoulders'
            value={secondary}
            onChange={onSecondaryChange}
            allMuscleGroups={allMuscleGroups}
            showSuggestions={suggestMuscles(primary, allMuscleGroups).length === 0}
            styles={styles}
          />
        </>
      )}
    </>
  );
}
