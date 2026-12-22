import React, { useMemo } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Text } from "@shared/components/Text";
import { Button, space, type } from "@shared/components/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { TUTORIAL } from "./chapters";

export default function TutorialIntro({
  onStart,
  onSkip,
}: {
  readonly onStart: () => void;
  readonly onSkip: () => void;
}): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[StyleSheet.absoluteFill, styles.root]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}
    >
      <Text style={styles.title} accessibilityRole="header">Welcome to OwnGains</Text>
      <Text style={styles.subtitle}>
        A quick tour of what is easy to miss, {TUTORIAL.length} short chapters. You can replay any of them from Tutorial, under About in Settings.
      </Text>
      <Button label="Start the tutorial" onPress={onStart} full />
      <Button label="Skip" variant="quiet" onPress={onSkip} full accessibilityLabel="Skip the tutorial" />
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { backgroundColor: colors.background },
    content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: space.xl, gap: space.md },
    title: { ...type.title, color: colors.textPrimary },
    subtitle: { fontSize: 16, lineHeight: 24, color: colors.textSecondary, marginBottom: space.md },
  });
