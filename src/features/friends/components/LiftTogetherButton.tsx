import React from "react";
import { TouchableOpacity, ActivityIndicator, StyleSheet } from "react-native";
import { Text } from "@shared/components/Text";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";

interface LiftTogetherButtonProps {
  readonly onPress: () => void;
  readonly status?: string;
  readonly small?: boolean;
}

const LABEL_BY_STATUS: Record<string, string> = {
  sending: "Sending…",
  waiting: "Waiting…",
  active: "In session",
  declined: "Declined",
};

export function LiftTogetherButton({
  onPress,
  status,
  small = false,
}: LiftTogetherButtonProps): React.JSX.Element {
  const { colors } = useTheme();
  const liftStyles = makeLiftStyles(colors);
  const TONE_BY_STATUS: Record<string, string> = {
    active: colors.success,
    waiting: colors.warning,
    declined: colors.textSecondary,
  };
  const label = LABEL_BY_STATUS[status ?? ""] ?? "Lift together";
  const tone = TONE_BY_STATUS[status ?? ""] ?? colors.accent;
  const busy = status === "sending" || status === "waiting";
  return (
    <TouchableOpacity
      style={[
        liftStyles.button,
        small && liftStyles.buttonSmall,
        busy && { opacity: 0.75 },
      ]}
      onPress={onPress}
      disabled={busy || status === "active"}
      activeOpacity={0.8}
      hitSlop={small ? 8 : undefined}
      accessibilityRole='button'
    >
      {busy ? (
        <ActivityIndicator
          size='small'
          color={tone}
          style={{ marginRight: 6 }}
        />
      ) : null}
      <Text style={[liftStyles.label, { color: tone }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const makeLiftStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    button: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: 10,
      backgroundColor: colors.background,
    },
    buttonSmall: { minHeight: 32, paddingHorizontal: 12 },
    label: { fontWeight: "600", fontSize: 14 },
  });
