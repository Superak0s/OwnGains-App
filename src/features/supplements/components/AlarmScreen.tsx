import { useEffect, useState } from "react";
import { BackHandler, StyleSheet, TouchableOpacity, View } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { radius, space } from "@shared/components/ui";
import { DARK_COLORS } from "@shared/context/ThemeContext";
import { captureException } from "@shared/services/crashReporting";
import {
  DEFAULT_SNOOZE_SECONDS,
  dismissAlarm,
  formatSnooze,
  snoozeAlarm,
} from "@shared/services/supplementAlarms";

interface Props {
  readonly notificationId?: string;
  readonly title?: string;
  readonly body?: string;
  readonly snoozeSeconds?: number;
}

const formatNow = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Rendered by the native AlarmActivity over the lock screen, outside App and its providers. */
export default function AlarmScreen({
  notificationId,
  title,
  body,
  snoozeSeconds = DEFAULT_SNOOZE_SECONDS,
}: Props) {
  const [now, setNow] = useState(formatNow);

  useEffect(() => {
    const timer = setInterval(() => setNow(formatNow()), 10_000);
    // Back would close the page and silence the alarm without snoozing or dismissing it.
    const back = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => {
      clearInterval(timer);
      back.remove();
    };
  }, []);

  // BackHandler.exitApp finishes this activity only, since it has its own task.
  const finish = (action: (id: string) => void) => () => {
    try {
      if (notificationId) action(notificationId);
    } catch (error) {
      captureException(error, { stage: "AlarmScreen" });
    }
    BackHandler.exitApp();
  };

  const snooze = finish(snoozeAlarm);
  const dismiss = finish(dismissAlarm);

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <Figure
          style={styles.time}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.3}
        >
          {now}
        </Figure>
        <Text style={styles.title}>{title ?? "Supplement alarm"}</Text>
        {!!body && <Text style={styles.body}>{body}</Text>}
      </View>
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.button, styles.snooze]}
          onPress={snooze}
          accessibilityRole='button'
        >
          <Text style={styles.buttonText}>Snooze {formatSnooze(snoozeSeconds)}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, styles.dismiss]}
          onPress={dismiss}
          accessibilityRole='button'
        >
          <Text style={[styles.buttonText, styles.dismissText]}>Dismiss</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// Always dark: this is read at night, and useTheme (so Button too) throws without a provider.
const colors = DARK_COLORS;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    paddingTop: 96,
    paddingBottom: 64,
  },
  top: { gap: space.sm },
  time: { fontSize: 88, color: colors.textPrimary },
  title: { fontSize: 28, fontWeight: "700", color: colors.textPrimary },
  body: { fontSize: 16, color: colors.textSecondary },
  actions: { gap: space.lg },
  button: {
    minHeight: 72,
    borderRadius: radius.md,
    padding: space.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  snooze: { backgroundColor: colors.surface },
  dismiss: { backgroundColor: colors.accent },
  buttonText: { fontSize: 20, fontWeight: "700", color: colors.textPrimary },
  dismissText: { color: colors.textOnAccent },
});
