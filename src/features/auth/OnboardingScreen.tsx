// OwnGains runs no service of its own, so the storage choice has to be made
// before anything else: a server someone hosts, or this device alone.

import React, { useCallback, useMemo, useState } from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { radius, space, type } from "@shared/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { useAlert } from "@shared/components/CustomAlert";
import {
  getAppModeSync,
  setAppMode,
  setOnboardingComplete,
  type AppMode,
} from "@shared/services/appMode";
import { useAuth } from "@shared/context/AuthContext";
import { captureException } from "@shared/services/crashReporting";
import type { RootStackParamList } from "@shared/types";

type OnboardingScreenProps = {
  readonly navigation: NativeStackNavigationProp<
    RootStackParamList,
    "Onboarding"
  >;
};

const CHOICES: ReadonlyArray<{
  mode: AppMode;
  title: string;
  body: string;
}> = [
  {
    mode: "offline",
    title: "Keep it on this device",
    body: "Everything is stored on your phone, with no account and no server, and you can export or back it up whenever you like.",
  },
  {
    mode: "online",
    title: "Connect to a server",
    body: "Sync workouts across devices and train with friends.",
  },
];

export default function OnboardingScreen({
  navigation,
}: OnboardingScreenProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { isAuthenticated, logout } = useAuth();
  const { alert, AlertComponent } = useAlert();
  const [pending, setPending] = useState<AppMode | null>(null);
  const [failed, setFailed] = useState(false);
  const currentMode = useMemo(() => getAppModeSync(), []);
  // Reached from Settings rather than first launch: there is a session behind
  // this screen, so it must not be a one-way door.
  const canCancel = isAuthenticated;

  const commit = useCallback(
    async (mode: AppMode): Promise<void> => {
      setPending(mode);
      setFailed(false);
      try {
        // AuthContext listens on this: offline auto-connects a local profile,
        // online drops the session so a real login is required.
        await setAppMode(mode);
        // Re-picking the mode already in effect is a no-op in setAppMode, so
        // AuthContext never drops the session and the app silently rejoins the
        // previous server, the one thing this screen was opened to change.
        if (mode === "online" && currentMode === "online" && isAuthenticated) {
          await logout();
        }
        // Lifts the onboarding gate, so it has to come after the mode write.
        // Otherwise a failed write leaves the user with no mode set.
        await setOnboardingComplete(true);
      } catch (error) {
        // Local storage is unreachable, which breaks far more than onboarding.
        // Remain here so the tap can be retried, and say so. This is the first
        // screen of the app, with nothing else on it to fall back to.
        captureException(error, { stage: "onboardingSaveMode" });
        setFailed(true);
      } finally {
        setPending(null);
      }
    },
    [currentMode, isAuthenticated, logout],
  );

  const choose = useCallback(
    (mode: AppMode): void => {
      // Leaving offline mode does not delete anything, but the local profile
      // and its workouts become unreachable until the mode is switched back,
      // which is not obvious from a screen that only talks about storage.
      if (currentMode === "offline" && mode === "online") {
        alert(
          "Keep your on-device data?",
          "Your local profile and everything logged against it remain on this phone, but they are not visible while you are signed in to a server, and they are not copied over. Switch back to on-device storage any time to see them again.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Connect to a server", onPress: () => void commit(mode) },
          ],
        );
        return;
      }
      void commit(mode);
    },
    [alert, commit, currentMode],
  );

  const cancel = useCallback((): void => {
    void setOnboardingComplete(true);
  }, []);

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole='header'>
          OwnGains
        </Text>
        <Text style={styles.tagline}>
          A workout tracker you own. Pick how you want to store your training.
          You can change this later in Settings.
        </Text>

        <View style={styles.choices}>
          {CHOICES.map((choice, i) => (
            <TouchableOpacity
              key={choice.mode}
              style={[
                styles.choice,
                i < CHOICES.length - 1 && styles.choiceRule,
                pending !== null && styles.choiceDisabled,
              ]}
              onPress={() => choose(choice.mode)}
              disabled={pending !== null}
              accessibilityRole='button'
              accessibilityLabel={
                canCancel && choice.mode === currentMode
                  ? `${choice.title} (currently in use)`
                  : choice.title
              }
              accessibilityHint={choice.body}
              accessibilityState={{ disabled: pending !== null }}
            >
              <View style={styles.choiceText}>
                <Text style={styles.choiceTitle}>{choice.title}</Text>
                <Text style={styles.choiceBody}>{choice.body}</Text>
                {canCancel && choice.mode === currentMode && (
                  <Text style={styles.current}>In use now</Text>
                )}
              </View>
              {pending === choice.mode ? (
                <ActivityIndicator style={styles.choiceSide} color={colors.accent} />
              ) : (
                <View style={styles.choiceSide}>
                  <Icon name="chevronRight" color={colors.textMuted} />
                </View>
              )}
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.footnote}>
          To connect, use the official OwnGains server, which keeps body
          tracking on your phone, or a server you or a friend host. Whoever runs
          a self-hosted server controls the data on it.
        </Text>

        {failed && (
          <Text style={styles.error} accessibilityLiveRegion='assertive'>
            OwnGains could not save that choice because its local storage is
            unreachable. Tap again to retry. If it keeps failing, restarting the
            app usually clears it.
          </Text>
        )}

        {canCancel && (
          <TouchableOpacity
            onPress={cancel}
            disabled={pending !== null}
            style={styles.cancelButton}
            accessibilityRole='button'
            accessibilityLabel='Keep the current storage mode and go back'
          >
            <Text style={styles.cancelText}>Never mind, keep using {currentMode === "offline" ? "on-device storage" : "the server"}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.links}>
          <TouchableOpacity
            style={styles.link}
            onPress={() => navigation.navigate("PrivacyPolicy")}
            accessibilityRole='link'
            accessibilityLabel='Read the privacy policy'
          >
            <Text style={styles.linkText}>Privacy policy</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.link}
            onPress={() => navigation.navigate("TermsOfService")}
            accessibilityRole='link'
            accessibilityLabel='Read the terms of service'
          >
            <Text style={styles.linkText}>Terms of service</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.footnote}>
          OwnGains is a tracking tool, not medical advice.
        </Text>
      </ScrollView>
      {AlertComponent}
    </SafeAreaView>
  );
}

/** Title and tagline layout the privacy consent screen also uses. */
export const makeIntroStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: 24,
      paddingVertical: 32,
    },
    title: { ...type.title, color: colors.textPrimary },
    tagline: {
      fontSize: 16,
      lineHeight: 24,
      color: colors.textSecondary,
      marginTop: space.sm,
      marginBottom: space.xl,
    },
  });

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    ...makeIntroStyles(colors),
    choices: { backgroundColor: colors.surface, borderRadius: radius.lg },
    choice: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      padding: space.lg,
    },
    choiceRule: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    choiceDisabled: { opacity: 0.6 },
    choiceText: { flex: 1, gap: space.xs },
    choiceSide: { width: 20 },
    choiceTitle: { ...type.heading, color: colors.textPrimary },
    choiceBody: { fontSize: 16, lineHeight: 24, color: colors.textSecondary },
    current: { ...type.label, color: colors.accent },
    error: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.error,
      marginTop: space.md,
    },
    footnote: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textMuted,
      marginTop: space.md,
    },
    cancelButton: {
      minHeight: 44,
      justifyContent: "center",
      marginTop: space.md,
    },
    cancelText: { fontSize: 16, fontWeight: "600", color: colors.accent },
    links: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: space.xl,
      marginTop: space.md,
    },
    link: { minHeight: 44, justifyContent: "center" },
    linkText: { ...type.small, color: colors.accent },
  });
