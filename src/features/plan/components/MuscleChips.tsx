import React, { useMemo } from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { radius, space } from "@shared/components/ui";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { muscleGroups } from "@utils/exerciseDb";

interface MuscleChipsProps {
  readonly included: readonly string[];
  readonly excluded?: readonly string[];
  readonly onToggle: (muscle: string) => void;
  readonly muscles?: readonly string[];
}

export function MuscleChips({
  included,
  excluded = [],
  onToggle,
  muscles = muscleGroups(),
}: MuscleChipsProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.row}>
      {muscles.map((muscle) => {
        const isIncluded = included.includes(muscle);
        const isExcluded = excluded.includes(muscle);
        let state = "not filtered";
        if (isIncluded) state = "required";
        else if (isExcluded) state = "excluded";
        return (
          <TouchableOpacity
            key={muscle}
            onPress={() => onToggle(muscle)}
            accessibilityRole="button"
            accessibilityLabel={`${muscle}, ${state}`}
            accessibilityState={{ selected: isIncluded || isExcluded }}
            style={[
              styles.chip,
              isIncluded && styles.chipIncluded,
              isExcluded && styles.chipExcluded,
            ]}
          >
            {(isIncluded || isExcluded) && (
              <Icon
                name={isIncluded ? "plus" : "minus"}
                size={14}
                color={colors.textOnAccent}
              />
            )}
            <Text
              style={[
                styles.chipText,
                (isIncluded || isExcluded) && styles.chipTextActive,
              ]}
            >
              {muscle}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: space.sm,
      marginTop: space.md,
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.xs,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      borderRadius: radius.pill,
      paddingHorizontal: space.md,
      minHeight: 44,
    },
    chipIncluded: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    chipExcluded: {
      backgroundColor: colors.error,
      borderColor: colors.error,
    },
    chipText: { fontSize: 14, fontWeight: "600", color: colors.textSecondary },
    chipTextActive: { color: colors.textOnAccent },
  });
