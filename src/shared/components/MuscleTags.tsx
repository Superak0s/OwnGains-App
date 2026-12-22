import React, { useMemo } from "react";
import { View, StyleSheet } from "react-native";
import { Text } from "@shared/components/Text";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";

type MuscleTagsProps = {
  readonly primaryMuscles?: readonly string[];
  readonly secondaryMuscles?: readonly string[];
};

export function MuscleTags({
  primaryMuscles = [],
  secondaryMuscles = [],
}: MuscleTagsProps): React.JSX.Element | null {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  if (primaryMuscles.length === 0 && secondaryMuscles.length === 0) return null;

  return (
    <View style={styles.container}>
      {primaryMuscles.length > 0 && (
        <Text
          style={styles.primary}
          accessibilityLabel={`Main muscles: ${primaryMuscles.join(", ")}`}
        >
          {primaryMuscles.join(", ")}
        </Text>
      )}
      {secondaryMuscles.length > 0 && (
        <Text
          style={styles.secondary}
          accessibilityLabel={`Secondary muscles: ${secondaryMuscles.join(", ")}`}
        >
          {secondaryMuscles.join(", ")}
        </Text>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { marginTop: 4, gap: 2 },
    primary: { fontSize: 14, color: colors.textSecondary, textTransform: "capitalize" },
    secondary: { fontSize: 14, color: colors.textMuted, textTransform: "capitalize" },
  });
