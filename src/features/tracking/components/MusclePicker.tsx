import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { BodyMap3D } from "@shared/components/bodyMap/BodyMap3D";
import { Button, Chip, space, useUi } from "@shared/components/ui";
import makeStyles from "../styles";
import {
  MUSCLE_GROUPS,
  MUSCLE_GROUP_LABELS,
  type MuscleGroup,
} from "../types/muscleRecovery";

interface MusclePickerProps {
  readonly label?: string;
  readonly selected?: readonly string[];
  readonly onToggle: (muscle: MuscleGroup) => void;
  /** Extra chips shown after the built-in muscle groups. */
  readonly children?: React.ReactNode;
}

const NONE: readonly string[] = [];

/** Picks muscle groups on a 3D body, or from a searchable list. */
export function MusclePicker({
  label,
  selected = NONE,
  onToggle,
  children,
}: MusclePickerProps): React.JSX.Element {
  const { ui, colors } = useUi();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [search, setSearch] = useState("");
  const [showList, setShowList] = useState(false);
  const query = search.trim().toLowerCase();
  const listed = showList
    ? MUSCLE_GROUPS.filter((muscle) =>
        MUSCLE_GROUP_LABELS[muscle].toLowerCase().includes(query),
      )
    : MUSCLE_GROUPS.filter((muscle) => selected.includes(muscle));
  return (
    <View style={{ gap: space.md }}>
      {label ? (
        <Text style={styles.inputLabel}>
          {label}{" "}
          {selected.length > 0 ? (
            <Text style={styles.inputLabelOptional}>
              ({selected.length} selected)
            </Text>
          ) : null}
        </Text>
      ) : null}
      <BodyMap3D selected={selected} onPress={onToggle} />
      <Button
        label={showList ? "Hide list" : "Pick from a list"}
        variant="quiet"
        onPress={() => setShowList((shown) => !shown)}
      />
      {showList ? (
        <TextInput
          style={styles.input}
          placeholder="Search muscle groups"
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      ) : null}
      {listed.length > 0 || children ? (
        <View style={ui.chipRow}>
          {listed.map((muscle) => (
            <Chip
              key={muscle}
              label={MUSCLE_GROUP_LABELS[muscle]}
              selected={selected.includes(muscle)}
              onPress={() => onToggle(muscle)}
            />
          ))}
          {children}
        </View>
      ) : null}
    </View>
  );
}
