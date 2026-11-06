import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { Button } from "@shared/components/ui";
import { TrainerLoggedBadge } from "@shared/components/TrainerLoggedBadge";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { useWorkoutPick } from "@shared/context/WorkoutContext";
import type { GroupedExercise, SetTiming } from "@shared/types";
import { formatTime } from "@utils/timeEstimation";
import { formatClockTime, formatDate } from "@utils/format";
import { dayLabel } from "@utils/dayCarryOver";
import { formatDrops, kgToDisplay } from "@features/workout/utils";
import { DropChips } from "@shared/components/DropChips";

type WeightUnit = "kg" | "lbs";

interface DetailsSession {
  readonly dayNumber?: number;
  readonly dayTitle?: string;
  readonly startTime?: string | number;
  readonly endTime?: string;
  readonly totalDuration?: number;
  readonly completedSets?: number;
  readonly primaryMuscles?: string[];
  readonly groupedExercises?: GroupedExercise[];
  readonly loggedByTrainerId?: string | null;
  readonly loggedByTrainerUsername?: string | null;
  readonly note?: string | null;
}

/** The part of a "Day N — Title" day title after the dash, or "" when the day has none. */
export function sessionTitle(session: { readonly dayTitle?: string | null }): string {
  if (!session.dayTitle) return "";
  const parts = session.dayTitle.split("—");
  return parts.length > 1 ? parts[1].trim() : session.dayTitle;
}

// Shared sessions can arrive with MySQL decimals serialized as strings.
const formatSetLine = (weight: unknown, reps: unknown, unit: WeightUnit): string =>
  `${kgToDisplay(Number(weight) || 0, unit)}${unit} × ${Number(reps) || 0}`;

/**
 * A finished session's summary and sets, with weights in the viewer's unit.
 *
 * @param onSaveNote - Makes the workout note editable. Without it the note is read-only.
 */
export function SessionDetails({
  session,
  onSaveNote,
}: {
  readonly session: DetailsSession;
  readonly onSaveNote?: (note: string | null) => Promise<void>;
}): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { weightUnit } = useWorkoutPick("weightUnit");
  const title = sessionTitle(session);
  const details: [string, string][] = [
    [
      "Date",
      formatDate(session.startTime ?? "", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    ],
    ["Start Time", formatClockTime(session.startTime ?? "")],
    ...(session.endTime ? [["End Time", formatClockTime(session.endTime)] as [string, string]] : []),
    ["Duration", formatTime(session.totalDuration ?? 0, "N/A")],
    ["Sets Completed", `${session.completedSets ?? 0}`],
  ];
  return (
    <>
      <View style={styles.detailSection}>
        <Text style={styles.detailTitle} accessibilityRole="header">
          {dayLabel(session.dayNumber)}
        </Text>
        {!!title && <Text style={styles.detailSubtitle}>{title}</Text>}
        <TrainerLoggedBadge {...session} />
        {!!session.primaryMuscles?.length && (
          <View style={styles.muscleGroupsRow}>
            {session.primaryMuscles.map((group) => (
              <View key={group} style={styles.muscleTag}>
                <Text style={styles.muscleTagText}>{group}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.detailSection}>
        {details.map(([label, value]) => (
          <View key={label} style={styles.detailRow} accessible>
            <Text style={styles.detailLabel}>{label}</Text>
            <Text style={styles.detailValue}>{value}</Text>
          </View>
        ))}
      </View>

      {onSaveNote ? (
        <NoteEditor
          key={session.note ?? ""}
          saved={session.note ?? ""}
          onSave={onSaveNote}
          styles={styles}
          placeholderColor={colors.textMuted}
        />
      ) : (
        !!session.note && (
          <View style={styles.detailSection}>
            <Text style={styles.detailSectionTitle} accessibilityRole="header">
              Note
            </Text>
            <Text style={styles.noteText}>{session.note}</Text>
          </View>
        )
      )}

      {!!session.groupedExercises?.length && (
        <View style={styles.detailSection}>
          <Text style={styles.detailSectionTitle} accessibilityRole="header">
            Exercises
          </Text>
          {session.groupedExercises.map((exercise) => (
            <ExerciseCard
              key={exercise.exerciseName}
              exercise={exercise}
              weightUnit={weightUnit}
              styles={styles}
            />
          ))}
        </View>
      )}
    </>
  );
}

function NoteEditor({
  saved,
  onSave,
  styles,
  placeholderColor,
}: {
  readonly saved: string;
  readonly onSave: (note: string | null) => Promise<void>;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly placeholderColor: string;
}): React.JSX.Element {
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const dirty = draft.trim() !== saved;
  const save = async () => {
    setSaving(true);
    try {
      await onSave(draft.trim() || null);
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailSectionTitle} accessibilityRole="header">
        Note
      </Text>
      <TextInput
        style={styles.noteInput}
        value={draft}
        onChangeText={setDraft}
        placeholder='How did this workout go? (optional)'
        placeholderTextColor={placeholderColor}
        accessibilityLabel='Workout note, optional'
        maxLength={2000}
        multiline
      />
      {dirty && (
        <Button
          label={saving ? "Saving…" : "Save note"}
          onPress={() => void save()}
          disabled={saving}
          size='sm'
          style={styles.noteSave}
        />
      )}
    </View>
  );
}

function ExerciseCard({
  exercise,
  weightUnit,
  styles,
}: {
  readonly exercise: GroupedExercise;
  readonly weightUnit: WeightUnit;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  return (
    <View style={styles.exerciseCard}>
      <View style={styles.exerciseHeader}>
        <Text style={styles.exerciseName}>{exercise.exerciseName}</Text>
        <Text style={styles.exerciseSetsCount}>{`${exercise.sets.length} sets`}</Text>
      </View>
      {exercise.sets.map((set, index) => (
        <SetRow
          key={set.id ?? `${set.setIndex}-${set.endTime}`}
          set={set}
          isFirst={index === 0}
          weightUnit={weightUnit}
          styles={styles}
        />
      ))}
    </View>
  );
}

function SetRow({
  set,
  isFirst,
  weightUnit,
  styles,
}: {
  readonly set: SetTiming;
  readonly isFirst: boolean;
  readonly weightUnit: WeightUnit;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  const line = formatSetLine(set.weight, set.reps, weightUnit);
  const duration = set.setDuration ? formatTime(set.setDuration) : "";
  return (
    <View
      style={[styles.setRow, isFirst && styles.setRowFirst]}
      accessible
      accessibilityLabel={[`Set ${set.setIndex + 1}`, line, formatDrops(set.drops, weightUnit), duration]
        .filter(Boolean)
        .join(", ")}
    >
      <Text style={styles.setRowIndex}>{set.setIndex + 1}</Text>
      <View style={styles.setRowMainColumn}>
        <Text style={styles.setRowMain}>{line}</Text>
        <DropChips drops={set.drops} unit={weightUnit} />
      </View>
      <Text style={styles.setRowDuration}>{duration}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    detailSection: { marginBottom: 25 },
    detailTitle: {
      fontSize: 24,
      fontWeight: "bold",
      color: colors.textPrimary,
      marginBottom: 4,
    },
    detailSubtitle: {
      fontSize: 16,
      color: colors.textSecondary,
      marginBottom: 12,
    },
    muscleGroupsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginRight: -8,
      marginBottom: -8,
    },
    muscleTag: {
      backgroundColor: colors.accentLight,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      marginRight: 8,
      marginBottom: 8,
    },
    muscleTagText: { color: colors.accent, fontSize: 13, fontWeight: "500" },
    detailRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.separator,
    },
    detailLabel: { fontSize: 15, color: colors.textSecondary },
    detailValue: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
    detailSectionTitle: {
      fontSize: 18,
      fontWeight: "bold",
      color: colors.textPrimary,
      marginBottom: 12,
    },
    exerciseCard: {
      backgroundColor: colors.inputBackground,
      borderRadius: 12,
      padding: 16,
      paddingBottom: 8,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.inputBorder,
    },
    exerciseHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingBottom: 8,
    },
    exerciseName: {
      fontSize: 16,
      fontWeight: "bold",
      color: colors.textPrimary,
      flex: 1,
    },
    exerciseSetsCount: { fontSize: 14, color: colors.accent, fontWeight: "600" },
    setRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.inputBorder,
    },
    setRowFirst: { borderTopWidth: 0 },
    setRowIndex: {
      width: 28,
      fontSize: 14,
      fontWeight: "700",
      color: colors.textMuted,
    },
    setRowMainColumn: { flex: 1 },
    setRowMain: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    setRowDuration: { fontSize: 14, color: colors.textSecondary },
    noteText: { fontSize: 15, color: colors.textPrimary, lineHeight: 21 },
    noteInput: {
      backgroundColor: colors.inputBackground,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      padding: 12,
      minHeight: 80,
      fontSize: 15,
      color: colors.textPrimary,
      textAlignVertical: "top",
    },
    noteSave: { marginTop: 10, alignSelf: "flex-end" },
  });
