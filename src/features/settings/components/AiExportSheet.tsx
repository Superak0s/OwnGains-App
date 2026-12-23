import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import ModalSheet from "@shared/components/ModalSheet";
import { Button, Chip, SectionLabel, radius, space } from "@shared/components/ui";
import { showToast } from "@shared/components/toast";
import { userFacingError } from "@shared/services/apiError";
import { trackFeature } from "@shared/services/crashReporting";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { authService } from "@features/auth/services";
import { isDeviceBackup } from "@utils/deviceBackup";
import { DESTINATION_TEXT, writeBinaryExport, writeTextExport } from "@utils/writeJsonExport";
import { AI_CATEGORIES, buildAiText, buildAiZipBase64, type AiCategory } from "../utils/aiExport";
import { fetchAllSessions } from "../utils/offlineMigration";

const FILE_PREFIX = "owngains-ai";

interface Props {
  readonly visible: boolean;
  readonly onClose: () => void;
}

export default function AiExportSheet({ visible, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [picked, setPicked] = useState<AiCategory[]>(["workouts", "plan"]);
  const [format, setFormat] = useState<"text" | "zip">("text");
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const available = AI_CATEGORIES.filter(({ id }) => format === "zip" || id !== "photos").map(({ id }) => id);
  const categories = available.filter((id) => picked.includes(id));
  const allPicked = categories.length === available.length;

  const toggle = (id: AiCategory) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((other) => other !== id) : [...prev, id]));

  const close = () => {
    setError(null);
    onClose();
  };

  const run = async (share: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const [backup, sessions] = await Promise.all([
        authService.exportAccountData(),
        categories.includes("workouts") ? fetchAllSessions() : [],
      ]);
      if (!isDeviceBackup(backup)) throw new Error("Unexpected export format");
      const input = { backup, sessions, categories, goal };
      const saved =
        format === "zip"
          ? await writeBinaryExport(FILE_PREFIX, "zip", buildAiZipBase64(input), "application/zip", share)
          : await writeTextExport(FILE_PREFIX, "txt", buildAiText(input), "text/plain", share);
      trackFeature("backup", "export_ai", { format });
      if (saved.destination !== "shared") {
        showToast(`${saved.fileName} ${DESTINATION_TEXT[saved.destination]}`);
      }
      close();
    } catch (err) {
      setError(userFacingError(err, "The file couldn't be created."));
    } finally {
      setBusy(false);
    }
  };

  const blocked = busy || categories.length === 0;

  return (
    <ModalSheet
      visible={visible}
      onClose={close}
      title="Export for AI"
      subtitle="A file with your data and instructions, ready to give to the AI assistant you use"
      scrollable
    >
      <SectionLabel>What to include</SectionLabel>
      <View style={styles.chips}>
        <Chip
          label="All"
          selected={allPicked}
          onPress={() => setPicked(allPicked ? [] : AI_CATEGORIES.map(({ id }) => id))}
          accessibilityRole="checkbox"
        />
        {AI_CATEGORIES.map(({ id, label }) => (
          <Chip
            key={id}
            label={label}
            selected={categories.includes(id)}
            disabled={!available.includes(id)}
            onPress={() => toggle(id)}
            accessibilityRole="checkbox"
          />
        ))}
      </View>
      <SectionLabel>Format</SectionLabel>
      <View style={styles.chips} accessibilityRole="radiogroup">
        <Chip
          label="One text file"
          selected={format === "text"}
          onPress={() => setFormat("text")}
          accessibilityRole="radio"
        />
        <Chip label="Zip" selected={format === "zip"} onPress={() => setFormat("zip")} accessibilityRole="radio" />
      </View>
      <Text style={styles.note}>
        {format === "zip"
          ? "One file per category, plus photos if you pick them. Not every assistant opens a zip."
          : "Most assistants can read a text file. Progress photos need the zip."}
      </Text>
      <TextInput
        style={styles.input}
        value={goal}
        onChangeText={setGoal}
        placeholder="What do you want help with? (optional)"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="What you want help with, optional"
        maxLength={1000}
        multiline
        textAlignVertical="top"
      />
      <Text style={styles.note}>
        The file is not encrypted and can hold health data. OwnGains doesn't send it to any AI. The assistant you give
        it to handles it under its own privacy policy.
      </Text>
      {error ? (
        <View accessibilityLiveRegion="polite">
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={busy ? "Preparing…" : "Share"}
          onPress={() => void run(true)}
          disabled={blocked}
          style={styles.action}
        />
        <Button
          label="Save"
          variant="quiet"
          onPress={() => void run(false)}
          disabled={blocked}
          style={styles.action}
        />
      </View>
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginBottom: space.md },
    input: {
      backgroundColor: colors.inputBackground,
      color: colors.textPrimary,
      borderRadius: radius.md,
      padding: space.md,
      fontSize: 16,
      minHeight: 88,
      marginBottom: space.md,
    },
    note: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginBottom: space.md },
    error: { fontSize: 14, color: colors.error, marginBottom: space.md },
    actions: { flexDirection: "row", gap: space.sm },
    action: { flex: 1 },
  });
