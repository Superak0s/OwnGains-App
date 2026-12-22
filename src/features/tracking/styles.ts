import { StyleSheet } from "react-native";
import type { ThemeColors } from "@shared/context/ThemeContext";
import { radius, space } from "@shared/components/ui";
import { SCREEN_PADDING } from "@shared/layout";

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: SCREEN_PADDING,
    loadingBlock: { alignItems: "center", gap: space.sm, paddingVertical: space.xl },

    inputLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: 6,
      marginTop: space.md,
    },
    inputLabelOptional: {
      fontSize: 12,
      color: colors.textMuted,
      fontWeight: "400",
    },
    input: {
      color: colors.textPrimary,
      backgroundColor: colors.inputBackground,
      borderRadius: radius.md,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
      marginBottom: space.md,
      borderWidth: 1,
      borderColor: colors.inputBorder,
    },
    inputError: {
      fontSize: 12,
      color: colors.error,
      marginTop: -space.sm,
      marginBottom: space.md,
    },
    modalHint: {
      fontSize: 14,
      color: colors.textMuted,
      marginBottom: space.md,
    },

    optionalDivider: {
      flexDirection: "row",
      alignItems: "center",
      marginVertical: space.md,
      gap: space.sm,
    },
    optionalDividerLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
    },
    optionalDividerText: {
      fontSize: 12,
      color: colors.textMuted,
      textAlign: "center",
      flexShrink: 1,
    },

    loggedBlock: { marginBottom: space.lg },

    macroRow: { marginBottom: space.lg, gap: 6 },
    macroLabelRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "baseline",
    },
    macroLabel: { fontSize: 14, color: colors.textSecondary },
    macroValue: { fontSize: 16, color: colors.textPrimary },
    macroRange: { fontSize: 12, color: colors.textMuted, fontWeight: "400" },
    macroProgressText: { fontSize: 12, color: colors.textMuted },
  });

export default makeStyles;

export type TrackingStyles = ReturnType<typeof makeStyles>;
