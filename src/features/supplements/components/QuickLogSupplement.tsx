import { useState, useMemo, useRef } from "react";
import { View, StyleSheet } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import ModalSheet from "@shared/components/ModalSheet";
import {
  Button,
  Chip,
  SectionLabel,
  radius,
  space,
} from "@shared/components/ui";
import { useTheme } from "@shared/context/ThemeContext";
import { parseDecimal } from "@utils/format";
import type { ThemeColors } from "@shared/context/ThemeContext";
import { NOTE_MAX_LENGTH } from "@shared/limits";

interface QuickLogSupplementProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onLog: (amount: number, note: string, takenAt: string | null) => void;
  readonly supplementName?: string;
  readonly subtitle?: string;
  readonly unit?: string;
  readonly icon?: string;
  readonly defaultAmount?: number;
  readonly quickAmounts?: readonly number[];
}

const DEFAULT_QUICK_AMOUNTS = [3, 5, 10] as const;

export default function QuickLogSupplement({
  visible,
  onClose,
  onLog,
  supplementName = "Supplement",
  subtitle = "Quick entry",
  unit = "grams",
  icon = "💊",
  defaultAmount = 5,
  quickAmounts = DEFAULT_QUICK_AMOUNTS,
}: QuickLogSupplementProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [amount, setAmount] = useState(String(defaultAmount));
  const [note, setNote] = useState("");
  const [daysAgo, setDaysAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const isLoggingRef = useRef(false);

  const handleLog = () => {
    if (isLoggingRef.current) return;
    isLoggingRef.current = true;
    try {
      const parsed = parseDecimal(amount);
      if (parsed === null || parsed <= 0) {
        setError("Enter an amount greater than zero.");
        return;
      }
      setError(null);
      // Backdated entries keep the time of day from now, which is all a daily
      // streak needs and is less to ask for than a full date picker.
      let takenAt: string | null = null;
      if (daysAgo > 0) {
        const when = new Date();
        when.setDate(when.getDate() - daysAgo);
        takenAt = when.toISOString();
      }
      onLog(parsed, note, takenAt);
      setNote("");
      onClose();
    } finally {
      // Reset on every path: the parent currently unmounts this component on
      // close, but a sheet kept mounted would otherwise have a dead button.
      isLoggingRef.current = false;
    }
  };

  const DAY_CHOICES = [
    { days: 0, label: "Today" },
    { days: 1, label: "Yesterday" },
    { days: 2, label: "2 days ago" },
  ];

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      showCancelButton={false}
      showConfirmButton={false}
      title={`${icon} Log ${supplementName}`}
      subtitle={subtitle}
    >
      <View style={styles.section}>
        <SectionLabel>Amount</SectionLabel>
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={amount}
            onChangeText={(value) => {
              setAmount(value);
              if (error) setError(null);
            }}
            keyboardType='decimal-pad'
            placeholder={String(defaultAmount)}
            autoFocus
            accessibilityLabel={`Amount in ${unit}`}
          />
          <Text style={styles.inputUnit}>{unit}</Text>
        </View>
        {error && (
          <Text style={styles.errorText} accessibilityLiveRegion='polite'>
            {error}
          </Text>
        )}
        <View style={[styles.chips, styles.quickAmounts]}>
          {quickAmounts.map((q) => (
            <Chip
              key={q}
              label={`${q}${unit === "grams" ? "g" : unit}`}
              selected={amount === String(q)}
              onPress={() => setAmount(String(q))}
              accessibilityLabel={`Set amount to ${q} ${unit}`}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionLabel>When</SectionLabel>
        <View style={styles.chips}>
          {DAY_CHOICES.map((choice) => (
            <Chip
              key={choice.days}
              label={choice.label}
              selected={daysAgo === choice.days}
              onPress={() => setDaysAgo(choice.days)}
              accessibilityLabel={`Log for ${choice.label}`}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionLabel>Note (optional)</SectionLabel>
        <TextInput
          style={styles.noteInput}
          value={note}
          maxLength={NOTE_MAX_LENGTH}
          onChangeText={setNote}
          placeholder='e.g., with breakfast'
          accessibilityLabel='Note for this dose'
          multiline
        />
      </View>

      <View style={styles.buttons}>
        <Button
          label="Cancel"
          variant="quiet"
          style={{ flex: 1 }}
          onPress={onClose}
        />
        <Button
          label="Log entry"
          style={{ flex: 2 }}
          onPress={handleLog}
          accessibilityLabel={`Log ${amount} ${unit} of ${supplementName}`}
        />
      </View>
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    section: { marginBottom: space.lg },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
    quickAmounts: { marginTop: space.md },
    inputContainer: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.inputBackground,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
    },
    input: {
      flex: 1,
      fontSize: 28,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
      paddingVertical: space.sm,
      color: colors.textPrimary,
    },
    inputUnit: { fontSize: 16, color: colors.textMuted },
    errorText: { fontSize: 14, color: colors.error, marginTop: space.sm },
    noteInput: {
      backgroundColor: colors.inputBackground,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      borderRadius: radius.md,
      padding: space.md,
      fontSize: 16,
      color: colors.textPrimary,
      minHeight: 60,
      textAlignVertical: "top",
    },
    buttons: { flexDirection: "row", gap: space.md },
  });
