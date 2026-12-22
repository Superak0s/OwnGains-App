import { useMemo } from "react";
import { StyleSheet } from "react-native";
import { radius, space } from "@shared/components/ui";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";

export const usePracticeStyles = () => {
  const { colors } = useTheme();
  return useMemo(() => makeStyles(colors), [colors]);
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    demo: { gap: space.md },
    title: { fontSize: 16, fontWeight: "700", color: colors.textPrimary },
    muted: { fontSize: 14, color: colors.textSecondary },
    figure: { fontSize: 16, color: colors.textPrimary },
    link: { fontSize: 14, fontWeight: "600", color: colors.accent },
    between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    tap: { minHeight: 44 },
    surface: { borderRadius: radius.lg, backgroundColor: colors.surface, paddingHorizontal: space.lg },
    rule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
    item: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 48 },
    itemLabel: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    itemResult: { paddingBottom: space.md },
    result: { fontSize: 14, lineHeight: 20, color: colors.textPrimary },
    row: { flexDirection: "row", gap: space.sm, alignItems: "center" },
    input: {
      flex: 1,
      minHeight: 44,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      fontSize: 16,
      color: colors.textPrimary,
    },
    bannerBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.xs, minWidth: 44, minHeight: 44 },
    celebrate: { fontSize: 20, fontWeight: "700", color: colors.accent },
    effortRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    effortBtn: { width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", borderWidth: 1 },
    effortText: { fontSize: 14, fontWeight: "600" },
    pullArea: {
      height: 220,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      padding: space.lg,
    },
    mockList: { paddingVertical: space.md, gap: space.xs },
  });
