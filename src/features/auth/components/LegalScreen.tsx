import React, { useMemo, useRef } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Linking,
  type ScrollViewInstance,
} from "react-native";
import { Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { space, type } from "@shared/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { useAlert } from "@shared/components/CustomAlert";

export interface LegalSection {
  readonly title: string;
  /** Paragraphs are separated by a blank line. */
  readonly body: string;
  /** Rendered after the body as a tappable mailto row. */
  readonly email?: string;
}

interface LegalScreenProps {
  readonly title: string;
  readonly updated: string;
  readonly sections: ReadonlyArray<LegalSection>;
  readonly onBack: () => void;
}

/** Resolves false when the device has no mail client to take the mailto: intent. */
export const openEmail = async (email: string): Promise<boolean> => {
  try {
    await Linking.openURL(`mailto:${email}`);
    return true;
  } catch {
    return false;
  }
};

export default function LegalScreen({
  title,
  updated,
  sections,
  onBack,
}: LegalScreenProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { alert, AlertComponent } = useAlert();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const sectionY = useRef<Record<string, number>>({});

  const emailOrExplain = async (email: string): Promise<void> => {
    if (!(await openEmail(email)))
      alert(
        "No email app",
        `This device has no email app set up. The address is ${email}.`,
        [{ text: "OK" }],
        "info",
      );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
          accessibilityRole='button'
          accessibilityLabel='Go back'
        >
          <Icon name='chevronLeft' color={colors.accent} />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole='header'>
          {title}
        </Text>
        <Text style={styles.updated}>Last updated: {updated}</Text>
        <View style={styles.index}>
          <Text style={styles.indexTitle}>Contents</Text>
          {sections.map((section) => (
            <TouchableOpacity
              key={section.title}
              style={styles.indexLink}
              onPress={() =>
                scrollRef.current?.scrollTo({ y: sectionY.current[section.title] ?? 0 })
              }
              accessibilityRole='link'
              accessibilityLabel={`Jump to ${section.title}`}
            >
              <Text style={styles.indexLinkText}>{section.title}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {sections.map((section) => (
          <View
            key={section.title}
            style={styles.section}
            onLayout={(e) => {
              sectionY.current[section.title] = e.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.sectionTitle} accessibilityRole='header'>
              {section.title}
            </Text>
            {section.body.split("\n\n").map((paragraph) => (
              <Text key={paragraph} style={styles.sectionBody}>
                {paragraph}
              </Text>
            ))}
            {section.email && (
              <TouchableOpacity
                style={styles.emailButton}
                onPress={() => void emailOrExplain(section.email as string)}
                accessibilityRole='link'
                accessibilityLabel={`Email ${section.email}`}
              >
                <Text style={styles.emailText}>{section.email}</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </ScrollView>
      {AlertComponent}
    </SafeAreaView>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: space.lg },
    backButton: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: space.xs,
      paddingRight: space.md,
    },
    backButtonText: { ...type.body, color: colors.accent, fontWeight: "600" },
    content: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.xl * 2 },
    title: { ...type.title, color: colors.textPrimary },
    updated: { ...type.small, color: colors.textMuted, marginTop: space.xs, marginBottom: space.xl },
    index: { marginBottom: space.xl },
    indexTitle: { ...type.label, color: colors.textSecondary },
    indexLink: { minHeight: 44, justifyContent: "center" },
    indexLinkText: { ...type.body, color: colors.accent },
    section: { marginBottom: space.xl },
    sectionTitle: { ...type.heading, color: colors.textPrimary, marginBottom: space.sm },
    sectionBody: {
      ...type.body,
      color: colors.textPrimary,
      lineHeight: 24,
      marginBottom: space.md,
    },
    emailButton: { minHeight: 44, justifyContent: "center" },
    emailText: { ...type.body, color: colors.accent, fontWeight: "600" },
  });
