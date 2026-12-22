import React, { useMemo } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type ViewInstance,
} from "react-native";
import { Icon, type IconName } from "@shared/components/Icon";
import { Text } from "@shared/components/Text";
import { radius, space } from "@shared/components/ui";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";

interface SettingsRowProps {
  readonly label: string;
  readonly description?: React.ReactNode;
  readonly icon?: IconName;
  readonly value?: string;
  readonly busy?: boolean;
  readonly disabled?: boolean;
  readonly destructive?: boolean;
  readonly toggle?: {
    readonly value: boolean;
    readonly onChange: (on: boolean) => void;
    readonly label: string;
  };
  readonly right?: React.ReactNode;
  readonly onPress?: () => void;
  readonly accessibilityLabel?: string;
  readonly accessibilityRole?: AccessibilityRole;
  readonly accessibilityState?: AccessibilityState;
  readonly anchorRef?: React.Ref<ViewInstance>;
}

export function SettingsRow({
  label,
  description,
  icon,
  value,
  busy,
  disabled,
  destructive,
  toggle,
  right,
  onPress,
  accessibilityLabel,
  accessibilityRole = "button",
  accessibilityState,
  anchorRef,
}: SettingsRowProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  let accessory: React.ReactNode;
  if (busy) accessory = <ActivityIndicator color={colors.accent} />;
  else if (toggle)
    accessory = (
      <Switch
        value={toggle.value}
        onValueChange={toggle.onChange}
        disabled={disabled}
        trackColor={{ false: colors.surfaceBorder, true: colors.accent }}
        thumbColor={toggle.value ? colors.textOnAccent : colors.textMuted}
        accessibilityLabel={toggle.label}
      />
    );
  else {
    const opens =
      !!onPress && right === undefined && !destructive && busy === undefined;
    accessory = (
      <>
        {value !== undefined && <Text style={styles.value}>{value}</Text>}
        {right}
        {opens && <Icon name="chevronRight" color={colors.textMuted} />}
      </>
    );
  }

  const content = (
    <>
      {icon && (
        <Icon
          name={icon}
          color={destructive ? colors.error : colors.textSecondary}
        />
      )}
      <View style={styles.text}>
        <Text style={[styles.label, destructive && styles.danger]}>
          {label}
        </Text>
        {description ? (
          <Text style={styles.description}>{description}</Text>
        ) : null}
      </View>
      {accessory}
    </>
  );

  if (!onPress)
    return (
      <View ref={anchorRef} style={[styles.row, disabled && styles.disabled]}>
        {content}
      </View>
    );
  return (
    <TouchableOpacity
      ref={anchorRef}
      activeOpacity={0.6}
      style={[styles.row, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy, ...accessibilityState }}
    >
      {content}
    </TouchableOpacity>
  );
}

interface SettingsGroupProps {
  readonly title?: string;
  readonly footer?: string;
  readonly danger?: boolean;
  readonly children: React.ReactNode;
}

export function SettingsGroup({
  title,
  footer,
  danger,
  children,
}: SettingsGroupProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      {title && (
        <Text
          style={[styles.groupTitle, danger && styles.danger]}
          accessibilityRole="header"
        >
          {title}
        </Text>
      )}
      <View style={styles.card}>
        {rows.map((row, index) => (
          <React.Fragment key={index}>
            {index > 0 && <View style={styles.divider} />}
            {row}
          </React.Fragment>
        ))}
      </View>
      {footer && <Text style={styles.footer}>{footer}</Text>}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    group: { marginBottom: space.xl },
    groupTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: space.sm,
      marginLeft: space.xs,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      paddingHorizontal: space.lg,
    },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator },
    footer: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      marginTop: 8,
      marginHorizontal: 4,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 56,
      paddingVertical: 12,
      gap: 12,
    },
    disabled: { opacity: 0.5 },
    text: { flex: 1 },
    label: { fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    description: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      marginTop: 2,
    },
    value: { flexShrink: 1, fontSize: 16, color: colors.textSecondary, textAlign: "right" },
    danger: { color: colors.error },
  });
