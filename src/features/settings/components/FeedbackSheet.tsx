import { useMemo, useState } from "react";
import { Linking, StyleSheet, TouchableOpacity, View } from "react-native";
import Constants from "expo-constants";
import { Text, TextInput } from "@shared/components/Text";
import ModalSheet from "@shared/components/ModalSheet";
import { showToast } from "@shared/components/toast";
import { userFacingError } from "@shared/services/apiError";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { sendFeedback, type FeedbackKind } from "../services/feedback";

const FEEDBACK_EMAIL = "kostissuperak0s@gmail.com";
const MAX_MESSAGE = 4000;
const KINDS: { value: FeedbackKind; label: string }[] = [
  { value: "bug", label: "Bug" },
  { value: "idea", label: "Idea" },
  { value: "other", label: "Other" },
];

interface Props {
  readonly visible: boolean;
  readonly onClose: () => void;
}

export default function FeedbackSheet({ visible, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setKind("bug");
    setMessage("");
    setContact("");
    setError(null);
    onClose();
  };

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      await sendFeedback({ kind, message, contact });
      showToast("Thanks! Your feedback was sent.");
      close();
    } catch (err) {
      setError(userFacingError(err, "Your feedback couldn't be sent."));
    } finally {
      setSending(false);
    }
  };

  const emailInstead = () =>
    void Linking.openURL(
      `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
        `OwnGains feedback (v${Constants.expoConfig?.version ?? "?"})`,
      )}&body=${encodeURIComponent(message)}`,
    ).catch(() => setError(`No email app found. Write to ${FEEDBACK_EMAIL}.`));

  return (
    <ModalSheet
      visible={visible}
      onClose={close}
      title="Give Feedback"
      subtitle="Report a bug or suggest an idea"
      confirmText={sending ? "Sending…" : "Send"}
      onConfirm={() => void submit()}
      confirmDisabled={sending || !message.trim()}
      dirty={!!message.trim() || !!contact.trim()}
      scrollable
    >
      <View style={styles.kinds} accessibilityRole="radiogroup">
        {KINDS.map((k) => {
          const selected = kind === k.value;
          return (
            <TouchableOpacity
              key={k.value}
              style={[styles.kind, selected && styles.kindSelected]}
              onPress={() => setKind(k.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={k.label}
            >
              <Text style={[styles.kindText, selected && styles.kindTextSelected]}>{k.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <TextInput
        style={[styles.input, styles.message]}
        value={message}
        onChangeText={setMessage}
        placeholder="What happened, or what would you like to see?"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Feedback message"
        maxLength={MAX_MESSAGE}
        multiline
        textAlignVertical="top"
      />
      <TextInput
        style={styles.input}
        value={contact}
        onChangeText={setContact}
        placeholder="Email if you'd like a reply (optional)"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Email for a reply, optional"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        maxLength={200}
      />
      <Text style={styles.note}>
        Sent to the OwnGains developer with your app version, platform and
        Android version. If you're signed in to the official server, your
        username is attached too.
      </Text>
      {error ? (
        <View accessibilityLiveRegion="polite">
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity onPress={emailInstead} accessibilityRole="link">
            <Text style={styles.link}>Send it by email instead</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    kinds: { flexDirection: "row", gap: 8, marginBottom: 12 },
    kind: {
      flex: 1,
      alignItems: "center",
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.surfaceBorder,
      backgroundColor: colors.surfaceElevated,
    },
    kindSelected: { borderColor: colors.accent, backgroundColor: colors.accent },
    kindText: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
    kindTextSelected: { color: colors.textOnAccent },
    input: {
      borderWidth: 1,
      borderColor: colors.inputBorder,
      backgroundColor: colors.inputBackground,
      color: colors.textPrimary,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
      marginBottom: 10,
    },
    message: { minHeight: 140 },
    note: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginBottom: 8 },
    error: { fontSize: 14, color: colors.error, marginTop: 4 },
    link: { fontSize: 14, fontWeight: "600", color: colors.accent, marginTop: 6 },
  });
