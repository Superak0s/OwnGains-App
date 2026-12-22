import React, { useMemo } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Icon } from "@shared/components/Icon";
import { Figure } from "@shared/components/Text";
import { radius, space } from "@shared/components/ui";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { useMessages } from "./MessagesContext";

export default function InboxButton(): React.JSX.Element | null {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { available, unreadCount, openInbox } = useMessages();
  if (!available) return null;
  return (
    <TouchableOpacity
      style={styles.button}
      onPress={openInbox}
      accessibilityRole="button"
      accessibilityLabel={unreadCount > 0 ? `Messages, ${unreadCount} unread` : "Messages"}
    >
      <Icon name="message" size={24} color={colors.textPrimary} />
      {unreadCount > 0 && (
        <View style={styles.badge}>
          <Figure style={styles.badgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Figure>
        </View>
      )}
    </TouchableOpacity>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    button: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    badge: {
      position: "absolute",
      top: 2,
      right: 0,
      minWidth: 18,
      minHeight: 18,
      borderRadius: radius.pill,
      paddingHorizontal: space.xs,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    badgeText: { color: colors.textOnAccent, fontSize: 12 },
  });
