import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { useAlert } from "@shared/components/CustomAlert";
import { generateId } from "@utils/format";
import { Button, EmptyState, radius, space } from "@shared/components/ui";
import { userFacingError } from "@shared/services/apiError";
import { reportAndReturn } from "@shared/services/crashReporting";
import { messagesApi } from "./services";
import { canEdit, clockLabel, dayLabel, markMineRead, mergeMessages, sameRun } from "./utils/conversation";
import { Avatar, BackButton, SendIcon } from "./parts";
import { threadEvents } from "./threadEvents";
import type { Message, Peer } from "./types";

/** Longest message the server accepts. */
export const MAX_MESSAGE_LENGTH = 2000;

interface ConversationScreenProps {
  readonly peer: Peer;
  readonly onBack: () => void;
  readonly onRead: (userUuid: string) => void;
  readonly onSent: (peer: Peer, message: Message) => void;
  /** A sent message was edited or deleted, so the conversation list may show a stale last message. */
  readonly onChanged: () => void;
}

export default function ConversationScreen({
  peer,
  onBack,
  onRead,
  onSent,
  onChanged,
}: ConversationScreenProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [canSend, setCanSend] = useState(true);
  const [hasOlder, setHasOlder] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [editing, setEditing] = useState<Message | null>(null);
  const { alert, AlertComponent } = useAlert();
  // One key per draft, so a retried send after a dropped response is stored once.
  const sendKeyRef = useRef(generateId("idem"));
  const loadingOlderRef = useRef(false);
  const unreadWhileAwayRef = useRef(false);

  const markRead = useCallback(() => {
    onRead(peer.userUuid);
    void messagesApi.markRead(peer.userUuid).catch(reportAndReturn(undefined, { stage: "messagesMarkRead" }));
  }, [peer.userUuid, onRead]);

  useEffect(() => {
    let current = true;
    setMessages(null);
    setError(null);
    setLoadError(null);
    messagesApi
      .getThread(peer.userUuid)
      .then((thread) => {
        if (!current) return;
        setMessages(thread.messages);
        setCanSend(thread.canSend);
        setHasOlder(thread.messages.length > 0);
        markRead();
      })
      .catch((e: unknown) => {
        if (current) setLoadError(userFacingError(e, "Couldn't load the conversation."));
      });
    return () => {
      current = false;
    };
  }, [peer.userUuid, markRead, loadAttempt]);

  useEffect(
    () =>
      threadEvents.subscribe((e) => {
        if (e.type === "new" && e.fromUuid === peer.userUuid) {
          setMessages((list) => mergeMessages(list ?? [], [e.message]));
          // A message that arrives while the app is in the background has not been seen yet.
          if (AppState.currentState === "active") markRead();
          else unreadWhileAwayRef.current = true;
        } else if (e.type === "edited" && e.fromUuid === peer.userUuid) {
          setMessages((list) => list && list.map((m) => (m.id === e.message.id ? e.message : m)));
        } else if (e.type === "deleted" && e.fromUuid === peer.userUuid) {
          setMessages((list) => list && list.filter((m) => m.id !== e.messageId));
        } else if (e.type === "read" && e.byUuid === peer.userUuid) {
          setMessages((list) => list && markMineRead(list, e.readAt));
        }
      }),
    [peer.userUuid, markRead],
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !unreadWhileAwayRef.current) return;
      unreadWhileAwayRef.current = false;
      markRead();
    });
    return () => sub.remove();
  }, [markRead]);

  // The sheet's modal draws under a translucent status bar, so Android doesn't resize it for the keyboard.
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKeyboardHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const loadOlder = useCallback(async () => {
    const oldest = messages?.at(-1);
    if (!oldest || !hasOlder || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    try {
      const page = await messagesApi.getThread(peer.userUuid, oldest.id);
      setHasOlder(page.messages.length > 0);
      setMessages((list) => mergeMessages(list ?? [], page.messages));
    } catch (e) {
      // Scrolling to the top again retries.
      reportAndReturn(undefined, { stage: "messagesLoadOlder" })(e);
    } finally {
      loadingOlderRef.current = false;
    }
  }, [messages, hasOlder, peer.userUuid]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      if (editing) {
        const edited = await messagesApi.editMessage(peer.userUuid, editing.id, body);
        setEditing(null);
        setDraft("");
        setMessages((list) => list && list.map((m) => (m.id === edited.id ? edited : m)));
        onChanged();
        return;
      }
      const message = await messagesApi.sendMessage(peer.userUuid, body, sendKeyRef.current);
      sendKeyRef.current = generateId("idem");
      setDraft("");
      setMessages((list) => mergeMessages(list ?? [], [message]));
      onSent(peer, message);
    } catch (e) {
      setError(userFacingError(e, editing ? "Couldn't edit the message." : "Couldn't send the message."));
    } finally {
      setSending(false);
    }
  };

  const cancelEdit = () => {
    setEditing(null);
    setDraft("");
  };

  const remove = async (message: Message) => {
    setError(null);
    try {
      await messagesApi.deleteMessage(peer.userUuid, message.id);
      setMessages((list) => list && list.filter((m) => m.id !== message.id));
      if (editing?.id === message.id) cancelEdit();
      onChanged();
    } catch (e) {
      setError(userFacingError(e, "Couldn't delete the message."));
    }
  };

  const showOptions = (message: Message) =>
    alert(
      "Message",
      canEdit(message) ? "" : "Messages can be edited for 15 minutes after sending.",
      [
        ...(canEdit(message)
          ? [
              {
                text: "Edit",
                onPress: () => {
                  setEditing(message);
                  setDraft(message.body);
                },
              },
            ]
          : []),
        { text: "Delete", style: "destructive" as const, onPress: () => void remove(message) },
        { text: "Cancel", style: "cancel" as const },
      ],
    );


  const renderItem = ({ item, index }: { item: Message; index: number }) => {
    // Newest first, so the older neighbour is the next item.
    const older = messages?.[index + 1];
    const newDay = !older || dayLabel(older.createdAt) !== dayLabel(item.createdAt);
    const runStart = !sameRun(item, older);
    return (
      <View>
        {newDay && (
          <Text style={styles.day}>{dayLabel(item.createdAt)}</Text>
        )}
        <View style={[styles.bubbleRow, item.fromMe && styles.bubbleRowMine, runStart && styles.runStart]}>
          <Pressable
            onLongPress={item.fromMe && canSend ? () => showOptions(item) : undefined}
            accessibilityHint={item.fromMe && canSend ? "Long press to edit or delete" : undefined}
            style={[styles.bubble, item.fromMe ? styles.bubbleMine : styles.bubbleTheirs]}
            accessible
            accessibilityLabel={`${item.fromMe ? "You" : peer.username}, ${clockLabel(item.createdAt)}${
              item.fromMe && item.readAt ? ", seen" : ""
            }${item.editedAt ? ", edited" : ""}: ${item.body}`}
          >
            <Text style={item.fromMe ? styles.textMine : styles.textTheirs}>
              {item.body}
            </Text>
            <View style={styles.meta}>
              {item.editedAt && <Text style={[styles.time, item.fromMe && styles.timeMine]}>edited</Text>}
              <Text style={[styles.time, item.fromMe && styles.timeMine]}>{clockLabel(item.createdAt)}</Text>
              {item.fromMe && (
                <Text style={[styles.time, styles.timeMine]}>{item.readAt ? "Seen" : "Sent"}</Text>
              )}
            </View>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, Platform.OS === "android" && { paddingBottom: keyboardHeight }]}>
      <View style={styles.header}>
        <BackButton color={colors.textPrimary} label="Back to messages" onPress={onBack} />
        <Avatar name={peer.username} size={40} />
        <View style={styles.titleWrap}>
          <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
            {peer.username}
          </Text>
        </View>
      </View>

      {loadError ? (
        <EmptyState title="Couldn't load messages" text={loadError} style={styles.fill}>
          <Button label="Retry" onPress={() => setLoadAttempt((n) => n + 1)} />
        </EmptyState>
      ) : messages === null ? (
        <ActivityIndicator style={styles.fill} color={colors.accent} accessibilityLabel="Loading messages" />
      ) : messages.length === 0 ? (
        <EmptyState title={peer.username} text="No messages yet. Say hi." style={styles.fill} />
      ) : (
        <FlatList
          style={styles.fill}
          inverted
          data={messages}
          keyExtractor={(m) => String(m.id)}
          renderItem={renderItem}
          onEndReached={() => void loadOlder()}
          onEndReachedThreshold={0.3}
          contentContainerStyle={styles.list}
        />
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {canSend && editing && (
        <View style={styles.editBar}>
          <Text style={styles.editText}>Editing message</Text>
          <TouchableOpacity
            style={styles.editCancel}
            onPress={cancelEdit}
            accessibilityRole="button"
            accessibilityLabel="Cancel editing"
          >
            <Text style={styles.editCancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}
      {canSend ? (
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder="Message"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={MAX_MESSAGE_LENGTH}
            accessibilityLabel={`Message ${peer.username}`}
          />
          <TouchableOpacity
            style={[styles.send, !draft.trim() && styles.sendDisabled]}
            onPress={() => void send()}
            disabled={!draft.trim() || sending}
            accessibilityRole="button"
            accessibilityLabel={editing ? "Save edited message" : "Send message"}
            accessibilityState={{ disabled: !draft.trim() || sending, busy: sending }}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.textOnAccent} />
            ) : (
              <SendIcon color={colors.textOnAccent} />
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.closed}>
          You can read this conversation, but you are no longer friends or trainer and client, so you can't reply.
        </Text>
      )}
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
      gap: space.sm,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    titleWrap: { flex: 1 },
    title: { color: colors.textPrimary, fontSize: 20, fontWeight: "700" },
    fill: { flex: 1 },
    list: { paddingHorizontal: space.lg, paddingVertical: space.sm },
    day: {
      marginTop: space.lg,
      marginBottom: space.xs,
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "600",
    },
    bubbleRow: { flexDirection: "row", marginTop: space.xs },
    bubbleRowMine: { justifyContent: "flex-end" },
    runStart: { marginTop: space.md },
    bubble: {
      maxWidth: "80%",
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "flex-end",
      columnGap: space.sm,
      borderRadius: radius.lg,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
    },
    bubbleMine: { backgroundColor: colors.accent },
    bubbleTheirs: { backgroundColor: colors.surface },
    textMine: { flexShrink: 1, color: colors.textOnAccent, fontSize: 16, lineHeight: 22 },
    textTheirs: { flexShrink: 1, color: colors.textPrimary, fontSize: 16, lineHeight: 22 },
    meta: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: space.xs },
    time: { fontSize: 12, color: colors.textMuted },
    timeMine: { color: colors.textOnAccent },
    error: { paddingHorizontal: space.lg, paddingVertical: space.xs, color: colors.error, fontSize: 14 },
    editBar: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: space.lg,
    },
    editText: { color: colors.textSecondary, fontSize: 14, fontWeight: "600" },
    editCancel: { minHeight: 44, justifyContent: "center" },
    editCancelText: { color: colors.accent, fontSize: 14, fontWeight: "600" },
    composer: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: space.sm,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
    },
    input: {
      flex: 1,
      maxHeight: 120,
      minHeight: 44,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      color: colors.textPrimary,
      fontSize: 16,
    },
    send: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    sendDisabled: { opacity: 0.45 },
    closed: { padding: space.lg, color: colors.textMuted, fontSize: 14 },
  });
