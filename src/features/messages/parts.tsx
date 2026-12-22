import React from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import { Avatar as BaseAvatar } from "@shared/components/Avatar";
import { Icon } from "@shared/components/Icon";
import { useTheme } from "@shared/context/ThemeContext";

export function Avatar({ name, size }: { readonly name: string; readonly size: number }): React.JSX.Element {
  const { colors } = useTheme();
  return (
    <BaseAvatar
      name={name}
      size={size}
      style={{ backgroundColor: colors.separator }}
      textStyle={{ color: colors.textPrimary }}
    />
  );
}

export function BackButton({
  color,
  label,
  onPress,
}: {
  readonly color: string;
  readonly label: string;
  readonly onPress: () => void;
}): React.JSX.Element {
  return (
    <TouchableOpacity
      style={styles.back}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
    >
      <Icon name="chevronLeft" size={24} color={color} />
    </TouchableOpacity>
  );
}

export function SendIcon({ color }: { readonly color: string }): React.JSX.Element {
  return <Icon name="send" color={color} />;
}

const styles = StyleSheet.create({
  back: { width: 44, height: 44, alignItems: "flex-start", justifyContent: "center" },
});
