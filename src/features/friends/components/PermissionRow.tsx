import React, { useMemo } from "react";
import { View, StyleSheet, Switch, ActivityIndicator } from "react-native";
import { Text } from "@shared/components/Text";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";

interface PermissionRowProps {
  /** Accepted for existing callers, not rendered. */
  readonly title: string;
  readonly description: string;
  readonly granted: boolean;
  readonly loading?: boolean;
  readonly onGrant?: () => void;
  readonly onRevoke?: () => void;
  /** Read-only display (no Grant/Revoke actions) for permissions the friend granted you, not the reverse. */
  readonly readOnly?: boolean;
  readonly friendName?: string;
  readonly last?: boolean;
}

export function PermissionRow({
  title,
  description,
  granted,
  loading = false,
  onGrant,
  onRevoke,
  readOnly = false,
  friendName,
  last = false,
}: PermissionRowProps): React.JSX.Element {
  const { colors } = useTheme();
  const permStyles = useMemo(() => makePermStyles(colors), [colors]);
  const target = friendName ? ` for ${friendName}` : "";

  let actionBtn: React.JSX.Element;
  if (readOnly) {
    actionBtn = (
      <Text
        style={[
          permStyles.status,
          { color: granted ? colors.success : colors.textMuted },
        ]}
      >
        {granted ? "Granted" : "Not yet"}
      </Text>
    );
  } else {
    actionBtn = (
      <Switch
        value={granted}
        onValueChange={(on) => (on ? onGrant?.() : onRevoke?.())}
        trackColor={{ false: colors.surfaceBorder, true: colors.accent }}
        thumbColor={granted ? colors.textOnAccent : colors.textMuted}
        accessibilityLabel={`${title}${target}`}
        style={permStyles.toggle}
      />
    );
  }

  return (
    <View style={[permStyles.row, !last && permStyles.divider]}>
      <View style={permStyles.text}>
        <Text style={permStyles.title}>{title}</Text>
        <Text style={permStyles.desc}>{description}</Text>
      </View>
      {loading ? (
        <ActivityIndicator
          size='small'
          color={colors.accent}
          style={{ marginLeft: 12 }}
        />
      ) : (
        actionBtn
      )}
    </View>
  );
}

const makePermStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 44,
      paddingVertical: 12,
    },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    text: { flex: 1 },
    title: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: 2,
    },
    desc: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
    toggle: { marginLeft: 12 },
    status: { fontSize: 14, fontWeight: "600", marginLeft: 12 },
  });
