import React, { useMemo, useState } from "react";
import { View, StyleSheet, ScrollView } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { useTheme } from "@shared/context/ThemeContext";
import { useTrackingApis } from "../TrackingApisContext";
import { InjuryType, MuscleGroup } from "../types/muscleRecovery";
import { MusclePicker } from "./MusclePicker";
import ModalSheet from "@shared/components/ModalSheet";
import { IntensityPicker } from "@shared/components/IntensityPicker";
import { getSeverityColor } from "@utils/severityColor";
import makeStyles from "../styles";
import { Bar, Chip, Metric, radius, space } from "@shared/components/ui";
import { captureException, metric } from "@shared/services/crashReporting";
import { NOTE_MAX_LENGTH } from "@shared/limits";

interface LogInjuryModalProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onSuccess: () => void;
}

export const INJURY_TYPES: { value: InjuryType; label: string }[] = [
  { value: "strain", label: "Strain" },
  { value: "sprain", label: "Sprain" },
  { value: "tendonitis", label: "Tendonitis" },
  { value: "fracture", label: "Fracture" },
  { value: "dislocation", label: "Dislocation" },
  { value: "tear", label: "Tear" },
  { value: "overuse", label: "Overuse" },
  { value: "surgery", label: "Surgery" },
  { value: "other", label: "Other" },
];

function painLabel(value: number): string {
  if (value <= 2) return "Barely noticeable";
  if (value <= 5) return "Nagging";
  if (value <= 8) return "Limits what you can do";
  return "Stops you training";
}

export const LogInjuryModal: React.FC<LogInjuryModalProps> = ({
  visible,
  onClose,
  onSuccess,
}) => {
  const { injuryApi } = useTrackingApis();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [selectedMuscles, setSelectedMuscles] = useState<MuscleGroup[]>([]);
  const [injuryType, setInjuryType] = useState<InjuryType | "">("");
  const [painLevel, setPainLevel] = useState(5);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSelectMuscle = (muscle: MuscleGroup) => {
    setSelectedMuscles((prev) =>
      prev.includes(muscle) ? prev.filter((m) => m !== muscle) : [...prev, muscle],
    );
  };

  const handleSubmit = async () => {
    if (selectedMuscles.length === 0 || !injuryType) {
      setError("Pick at least one muscle group and an injury type.");
      return;
    }

    try {
      setError("");
      setSubmitting(true);
      const results = await Promise.allSettled(
        selectedMuscles.map((muscleGroup) =>
          injuryApi.logInjury({
            muscleGroup,
            injuryType,
            painLevel,
            startDate: new Date().toISOString(),
            note: notes.trim() || undefined,
          }),
        ),
      );
      const failedMuscles = selectedMuscles.filter(
        (_, i) => results[i].status === "rejected",
      );
      if (failedMuscles.length > 0) {
        // Keep only the failed muscles selected so a retry doesn't log the saved ones twice.
        if (failedMuscles.length < selectedMuscles.length) onSuccess();
        setSelectedMuscles(failedMuscles);
        throw (results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason;
      }
      onSuccess();
      setSelectedMuscles([]);
      setInjuryType("");
      setPainLevel(5);
      setNotes("");
      onClose();
    } catch (err) {
      console.error("Failed to log injury:", err);
      metric.count("tracking.injury_log_failed");
      captureException(err, { stage: "logInjury" });
      setError("Couldn't save the injury. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const painTone = getSeverityColor(painLevel, 3);

  return (
    <ModalSheet
      visible={visible}
      title="Log an injury"
      onClose={onClose}
      confirmText="Save"
      confirmDisabled={submitting || selectedMuscles.length === 0 || !injuryType}
      onConfirm={handleSubmit}
      cancelText="Cancel"
    >
      <ScrollView style={{ maxHeight: 600 }}>
        {error ? <Text style={styles.inputError}>{error}</Text> : null}

        <MusclePicker
          label="Where does it hurt?"
          selected={selectedMuscles}
          onToggle={handleSelectMuscle}
        />

        <Text style={styles.inputLabel}>What kind of injury?</Text>
        <View style={local.grid}>
          {INJURY_TYPES.map((type) => (
            <Chip
              key={type.value}
              label={type.label}
              selected={injuryType === type.value}
              onPress={() => setInjuryType(type.value)}
            />
          ))}
        </View>

        <View style={local.painBlock}>
          <Metric
            label="Pain"
            value={String(painLevel)}
            unit="/ 10"
            meta={painLabel(painLevel)}
            tone={painTone}
          />
          <Bar pct={(painLevel / 10) * 100} tone={painTone} />
          <IntensityPicker
            value={painLevel}
            onChange={setPainLevel}
            getColor={(level) => getSeverityColor(level, 3)}
            unselectedBackground={colors.inputBackground}
            unselectedBorder={colors.inputBorder}
            unselectedTextColor={colors.textSecondary}
            styles={{
              container: local.grid,
              button: {
                width: 36,
                height: 36,
                borderRadius: radius.sm,
                borderWidth: 1,
                justifyContent: "center",
                alignItems: "center",
              },
              buttonText: { fontSize: 13, fontWeight: "600" },
            }}
          />
        </View>

        <Text style={styles.inputLabel}>
          Notes <Text style={styles.inputLabelOptional}>(optional)</Text>
        </Text>
        <TextInput
          style={[styles.input, { minHeight: 80 }]}
          placeholder="How it happened, what makes it worse"
          placeholderTextColor={colors.textMuted}
          value={notes}
          maxLength={NOTE_MAX_LENGTH}
          onChangeText={setNotes}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />
      </ScrollView>
    </ModalSheet>
  );
};

const local = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  painBlock: { gap: space.md, marginTop: space.lg },
});

export default LogInjuryModal;
