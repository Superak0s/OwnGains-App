import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { useAlert } from "@shared/components/CustomAlert";
import { Button, EmptyState, radius, space, type } from "@shared/components/ui";
import { userFacingError } from "@shared/services/apiError";
import { friendsApi } from "@features/friends/services";
import ReportUserSheet from "@features/friends/components/ReportUserSheet";
import type { UserRef } from "@features/friends/types";
import { Avatar, BackButton } from "./parts";
import { listTimeLabel } from "./utils/conversation";
import type { Conversation } from "./types";

interface MessagesListScreenProps {
  readonly conversations: readonly Conversation[];
  readonly onOpen: (conversation: Conversation) => void;
  readonly onClose: () => void;
  readonly onRefresh: () => Promise<void>;
  readonly loadFailed: boolean;
}


export default function MessagesListScreen({
  conversations,
  onOpen,
  onClose,
  onRefresh,
  loadFailed,
}: MessagesListScreenProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [refreshing, setRefreshing] = useState(false);
  const [reportTarget, setReportTarget] = useState<UserRef | null>(null);
  const { alert, AlertComponent } = useAlert();

  const block = (c: Conversation): void =>
    alert(
      "Block user",
      `Block ${c.username}? They can no longer message you, they are removed from your friends and ` +
        `everything you share with each other stops. You can unblock them in Settings.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: async () => {
            try {
              await friendsApi.blockUser(c.userUuid);
              await onRefresh();
              alert("Blocked", `${c.username} has been blocked.`, [{ text: "OK" }], "success");
            } catch (e) {
              alert("Error", userFacingError(e, "Failed to block user"), [{ text: "OK" }], "error");
            }
          },
        },
      ],
      "warning",
    );

  const showSafetyActions = (c: Conversation): void =>
    alert(
      c.username,
      "Report this account to the server's operator, or block it so it can't contact you.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Report", onPress: () => setReportTarget({ id: c.userUuid, username: c.username }) },
        { text: "Block", style: "destructive", onPress: () => block(c) },
      ],
      "info",
    );

  const renderItem = ({ item }: { item: Conversation }) => {
    const unread = item.unreadCount > 0;
    const preview = `${item.lastMessage.fromMe ? "You: " : ""}${item.lastMessage.body}`;
    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => onOpen(item)}
        onLongPress={() => showSafetyActions(item)}
        accessibilityRole="button"
        accessibilityHint="Long press to report or block"
        accessibilityActions={[{ name: "longpress", label: "Report or block" }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === "longpress" && showSafetyActions(item)}
        accessibilityLabel={[
          `Conversation with ${item.username}`,
          unread ? `${item.unreadCount} unread` : null,
          preview,
        ]
          .filter(Boolean)
          .join(", ")}
      >
        <Avatar name={item.username} size={48} />
        <View style={styles.rowBody}>
          <View style={styles.line}>
            <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={1}>
              {item.username}
            </Text>
            <Text style={styles.time}>{listTimeLabel(item.lastMessage.createdAt)}</Text>
          </View>
          <View style={styles.line}>
            <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
              {preview}
            </Text>
            {unread && (
              <View style={styles.badge}>
                <Figure style={styles.badgeText}>{item.unreadCount > 99 ? "99+" : item.unreadCount}</Figure>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton color={colors.textPrimary} label="Close messages" onPress={onClose} />
        <Text style={styles.title} accessibilityRole="header">
          Messages
        </Text>
      </View>
      <FlatList
        data={conversations}
        keyExtractor={(c) => c.userUuid}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={conversations.length === 0 && styles.emptyContainer}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void onRefresh().finally(() => setRefreshing(false));
            }}
            colors={[colors.accent]}
            tintColor={colors.accent}
          />
        }
        ListEmptyComponent={
          loadFailed ? (
            <EmptyState
              title="Couldn't load messages"
              text="Check your connection and try again."
              style={styles.empty}
            >
              <Button label="Retry" onPress={() => void onRefresh()} />
            </EmptyState>
          ) : (
            <EmptyState
              title="No messages yet"
              text="Open a friend or client and tap Message to start a conversation."
              style={styles.empty}
            />
          )
        }
      />
      <ReportUserSheet
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onResult={(title, message, ok) => alert(title, message, [{ text: "OK" }], ok ? "success" : "error")}
      />
      {AlertComponent}
    </SafeAreaView>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.xs,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
    },
    title: { ...type.title, flex: 1, color: colors.textPrimary },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
    },
    rowBody: { flex: 1, gap: space.xs },
    line: { flexDirection: "row", alignItems: "center", gap: space.sm },
    name: { flexShrink: 1, color: colors.textPrimary, fontSize: 16, fontWeight: "600" },
    nameUnread: { fontWeight: "700" },
    time: { marginLeft: "auto", color: colors.textMuted, fontSize: 12 },
    preview: { flex: 1, color: colors.textMuted, fontSize: 14 },
    previewUnread: { color: colors.textPrimary, fontWeight: "600" },
    badge: {
      minWidth: 20,
      minHeight: 20,
      borderRadius: radius.pill,
      paddingHorizontal: space.xs,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    badgeText: { color: colors.textOnAccent, fontSize: 12 },
    separator: { height: StyleSheet.hairlineWidth, marginLeft: 76, backgroundColor: colors.separator },
    emptyContainer: { flexGrow: 1 },
    empty: { flex: 1 },
  });
