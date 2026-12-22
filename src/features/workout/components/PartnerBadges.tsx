import { View, StyleSheet } from "react-native";
import { Text } from "@shared/components/Text";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";

export function PartnerExercisePill({ username }: Readonly<{ username: string }>) {
  const { colors } = useTheme();
  const pillStyles = makePillStyles(colors);
  return (
    <View style={pillStyles.row}>
      <View style={pillStyles.dot} />
      <Text style={pillStyles.text}>{username} is here</Text>
    </View>
  );
}

function getSetDiffLabel(diff: number | null): string {
  if (diff === null) return "Also on your partner's plan";
  if (diff === 0) return "Same sets";
  return diff > 0 ? `+${diff} partner sets` : `${diff} partner sets`;
}

export function PartnerExerciseMatchBadge({
  partnerSets,
  mySets,
}: Readonly<{
  partnerSets: number | null;
  mySets: number;
}>) {
  const { colors } = useTheme();
  const diff = partnerSets === null ? null : partnerSets - mySets;
  const color = diff !== null && diff > 0 ? colors.warning : colors.textSecondary;
  return <Text style={[matchStyles.text, { color }]}>{getSetDiffLabel(diff)}</Text>;
}

export function PriorityMuscleGroupBadge({
  muscleGroup,
}: Readonly<{ muscleGroup: string }>) {
  const { colors } = useTheme();
  return (
    <Text
      style={[matchStyles.text, { color: colors.warning }]}
      accessibilityLabel={`Priority, ${muscleGroup} is behind this week`}
    >
      Priority
    </Text>
  );
}

const makePillStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginBottom: 4,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.accentDark,
    },
    text: { fontSize: 14, fontWeight: "600", color: colors.accentDark },
  });

const matchStyles = StyleSheet.create({
  text: { fontSize: 14, fontWeight: "600", marginBottom: 4 },
});
