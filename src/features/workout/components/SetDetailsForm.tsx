import React, { useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Switch,
  TouchableOpacity,
  View,
  type TextInputInstance,
} from "react-native";
import {
  Figure,
  FONTS,
  Text,
  TextInput,
  TypographyContext,
} from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import type { ThemeColors } from "@shared/context/ThemeContext";
import { Button, Chip, IconButton, useUi } from "@shared/components/ui";
import { formatDate, parseDecimal } from "@utils/format";
import { trackFeature } from "@shared/services/crashReporting";
import { estimateOneRepMax } from "@utils/oneRepMax";
import {
  displayToKg,
  kgToDisplay,
  parseDrops,
  parseReps,
  pickBestPerformanceSummary,
  repsInReserveLabel,
  stepWeight,
  validateWeightInput,
  type DropDraft,
  type PerformanceEntry,
  type ProgressionSuggestion,
} from "../utils";
import type { makeStyles } from "../WorkoutScreen";

const RIR_SCALE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export interface SetDraft {
  weight: string;
  reps: string;
  drops: DropDraft[];
  note: string;
  isWarmup: boolean;
  rir: number | null;
}

export const EMPTY_SET_DRAFT: SetDraft = {
  weight: "",
  reps: "",
  drops: [],
  note: "",
  isWarmup: false,
  rir: null,
};

type WeightUnit = "kg" | "lbs";

interface SetDetailsFormProps {
  styles: ReturnType<typeof makeStyles>;
  colors: ThemeColors;
  initial: SetDraft;
  weightUnit: WeightUnit;
  /** The active machine's arrow step in kg. Undefined uses the unit default. */
  weightStepKg?: number;
  loadingHistory: boolean;
  /** Past sessions could not be fetched, so "no previous data" would be wrong. */
  historyFailed: boolean;
  onRetryHistory: () => void;
  performanceHistory: ReturnType<typeof pickBestPerformanceSummary>;
  progression: ProgressionSuggestion | null;
  onDismissProgression: () => void;
  isAssisted: boolean;
  isSaving: boolean;
  onSave: (draft: SetDraft) => void;
  onSwitchUnit: (unit: WeightUnit) => void;
  onDelete?: () => void;
  /** Kept current so the parent can tell whether the user has started typing. */
  draftStartedRef: React.RefObject<boolean>;
  /** Called when the inputs start or stop differing from `initial`. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Holds the set inputs in this component so a keystroke re-renders this form, not the workout screen. */
export const SetDetailsForm = React.memo(function SetDetailsForm({
  styles,
  colors,
  initial,
  weightUnit,
  weightStepKg,
  loadingHistory,
  historyFailed,
  onRetryHistory,
  performanceHistory,
  progression,
  onDismissProgression,
  isAssisted,
  isSaving: isSavingSet,
  onSave,
  onSwitchUnit,
  onDelete,
  draftStartedRef,
  onDirtyChange,
}: SetDetailsFormProps): React.JSX.Element {
  const { ui } = useUi();
  const figureFont = useContext(TypographyContext).font === "default" && {
    fontFamily: FONTS.condensed.family,
  };
  const [weight, setWeight] = useState(initial.weight);
  const [reps, setReps] = useState(initial.reps);
  const [drops, setDrops] = useState(initial.drops);
  const [setNote, setSetNote] = useState(initial.note);
  const [isWarmupSet, setIsWarmupSet] = useState(initial.isWarmup);
  const [rir, setRir] = useState(initial.rir);
  const repsRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    draftStartedRef.current = weight.trim() !== "" || reps.trim() !== "";
  }, [weight, reps, draftStartedRef]);

  const dirty =
    weight !== initial.weight ||
    reps !== initial.reps ||
    drops !== initial.drops ||
    setNote !== initial.note ||
    isWarmupSet !== initial.isWarmup ||
    rir !== initial.rir;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const parsedReps = parseReps(reps);
  const hasValidReps = parsedReps !== null;
  const weightError = validateWeightInput(weight, weightUnit);
  // Assistance is not load, so an estimated 1RM from it means nothing.
  const liveOneRepMax = isAssisted
    ? 0
    : estimateOneRepMax(displayToKg(weight, weightUnit), parsedReps ?? 0);

  const switchWeightUnit = (unit: WeightUnit) => {
    if (weightUnit === unit) return;
    const current = parseDecimal(weight);
    if (current !== null && current > 0) {
      setWeight(kgToDisplay(displayToKg(weight, weightUnit), unit));
    }
    if (drops.length)
      setDrops(
        drops.map((d) =>
          parseDecimal(d.weight)
            ? { ...d, weight: kgToDisplay(displayToKg(d.weight, weightUnit), unit) }
            : d,
        ),
      );
    onSwitchUnit(unit);
  };

  const save = () =>
    onSave({ weight, reps, drops, note: setNote, isWarmup: isWarmupSet, rir });
  const hasWeight = weight.trim() !== "";
  const dropsValid = parseDrops(drops, weightUnit) !== null;
  const canSave =
    !isSavingSet && hasValidReps && hasWeight && !weightError && dropsValid;
  const last = performanceHistory?.last;
  const lastWeight = last ? kgToDisplay(last.weight, weightUnit) : "0";
  const stepLabel = stepWeight("0", weightUnit, weightStepKg, 1);
  const nudge = (direction: 1 | -1) =>
    setWeight(stepWeight(weight, weightUnit, weightStepKg, direction, lastWeight));
  const addDrop = () => {
    const from = drops.at(-1)?.weight ?? weight;
    setDrops([
      ...drops,
      { weight: stepWeight(from, weightUnit, weightStepKg, -1, lastWeight), reps: "" },
    ]);
    trackFeature("drop_set", "add");
  };
  const editDrop = (index: number, change: Partial<DropDraft>) =>
    setDrops(drops.map((d, i) => (i === index ? { ...d, ...change } : d)));

  return (
    <View style={styles.setFormBody}>
      <ScrollView
        showsVerticalScrollIndicator
        keyboardShouldPersistTaps='handled'
        bounces={false}
      >
        <View style={styles.inputGroup}>
          {last && (
            <Text style={styles.lastTime}>
              Last time: {kgToDisplay(last.weight, weightUnit)}
              {weightUnit} × {last.reps}
            </Text>
          )}
          <View style={styles.weightRow}>
            <View style={styles.weightColumn}>
              <Text style={styles.inputLabel}>Weight ({weightUnit})</Text>
              <TextInput
                style={[styles.input, styles.bigInput, figureFont]}
                value={weight}
                onChangeText={setWeight}
                keyboardType='decimal-pad'
                autoFocus
                returnKeyType='next'
                submitBehavior='submit'
                onSubmitEditing={() => repsRef.current?.focus()}
                placeholder='0'
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={`Weight in ${weightUnit}, leave zero for bodyweight`}
              />
            </View>
            <View style={styles.repsColumn}>
              <Text style={styles.inputLabel}>Reps</Text>
              <TextInput
                ref={repsRef}
                style={[styles.input, styles.bigInput, figureFont]}
                value={reps}
                onChangeText={setReps}
                keyboardType='number-pad'
                returnKeyType='done'
                onSubmitEditing={() => {
                  if (canSave) save();
                }}
                placeholder='0'
                placeholderTextColor={colors.textMuted}
                accessibilityLabel='Reps'
              />
            </View>
          </View>
          <View style={styles.weightArrows}>
            <TouchableOpacity
              style={styles.weightArrowButton}
              accessibilityRole='button'
              accessibilityLabel={`Decrease weight by ${stepLabel} ${weightUnit}`}
              onPress={() => nudge(-1)}
            >
              <Icon name='minus' color={colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.weightArrowButton}
              accessibilityRole='button'
              accessibilityLabel={`Increase weight by ${stepLabel} ${weightUnit}`}
              onPress={() => nudge(1)}
            >
              <Icon name='plus' color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          {weightError && (
            <Text style={styles.inputError}>{weightError}</Text>
          )}
          {!hasWeight && (
            <Text style={styles.inputHint}>
              Enter a weight, or 0 for bodyweight.
            </Text>
          )}
          {!hasValidReps && (
            <Text style={styles.inputHint}>
              Enter at least 1 rep to save.
            </Text>
          )}
          {liveOneRepMax > 0 && (
            <Text style={styles.oneRepMaxHint}>
              Est. 1RM {kgToDisplay(liveOneRepMax, weightUnit)}
              {weightUnit}
            </Text>
          )}
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Weight unit for this exercise</Text>
          <View style={ui.chipRow} accessibilityRole='radiogroup'>
            <Chip
              label='kg'
              selected={weightUnit === "kg"}
              accessibilityRole='radio'
              accessibilityLabel='Kilograms'
              onPress={() => switchWeightUnit("kg")}
            />
            <Chip
              label='lbs'
              selected={weightUnit === "lbs"}
              accessibilityRole='radio'
              accessibilityLabel='Pounds'
              onPress={() => switchWeightUnit("lbs")}
            />
          </View>
        </View>
        {isAssisted && (
          <Text style={styles.assistedInfoText}>
            Assisted exercise: Weight represents assistance from the machine.
            Lower = harder.
          </Text>
        )}
        <View style={styles.inputGroup}>
          {drops.length > 0 && (
            <Text style={styles.inputLabel}>Drops ({weightUnit} × reps)</Text>
          )}
          {drops.map((drop, index) => (
             
            <View key={index} style={styles.dropRow}>
              <TextInput
                style={[styles.input, styles.weightInput]}
                value={drop.weight}
                onChangeText={(text) => editDrop(index, { weight: text })}
                keyboardType='decimal-pad'
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={`Drop ${index + 1} weight in ${weightUnit}`}
              />
              <TextInput
                style={[styles.input, styles.weightInput]}
                value={drop.reps}
                onChangeText={(text) => editDrop(index, { reps: text })}
                keyboardType='number-pad'
                autoFocus={drop.reps === ""}
                placeholder='reps'
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={`Drop ${index + 1} reps`}
              />
              <IconButton
                icon='close'
                tone='danger'
                label={`Remove drop ${index + 1}`}
                onPress={() => setDrops(drops.filter((_, i) => i !== index))}
              />
            </View>
          ))}
          {!dropsValid && (
            <Text style={styles.inputHint}>
              Fill in a weight and reps for each drop, or remove it.
            </Text>
          )}
          <Button
            label='Add drop'
            variant='quiet'
            size='sm'
            accessibilityLabel='Add a drop: keep going at a lower weight'
            onPress={addDrop}
          />
        </View>

        {progression && !isWarmupSet && (
          <View style={styles.progressionPrompt}>
            {progression.direction !== "same" && (
              <Icon
                name={progression.direction === "up" ? "arrowUp" : "arrowDown"}
                size={20}
                color={colors.textSecondary}
              />
            )}
            <Text style={styles.progressionPromptText}>
              {progression.reason}. Try{" "}
              {kgToDisplay(progression.weightKg, weightUnit)}
              {weightUnit} × {progression.reps}?
            </Text>
            <Button
              label='Use it'
              variant='quiet'
              accessibilityLabel={`Use ${kgToDisplay(progression.weightKg, weightUnit)} ${weightUnit} for ${progression.reps} reps`}
              onPress={() => {
                setWeight(kgToDisplay(progression.weightKg, weightUnit));
                setReps(String(progression.reps));
                trackFeature("progression", "apply", { direction: progression.direction });
                onDismissProgression();
              }}
            />
            <IconButton
              icon='close'
              label='Dismiss progression suggestion'
              onPress={() => {
                trackFeature("progression", "dismiss", { direction: progression.direction });
                onDismissProgression();
              }}
            />
          </View>
        )}

        {loadingHistory && (
          <Text style={[styles.historyText, styles.inputGroup]}>Loading history...</Text>
        )}
        {!loadingHistory && performanceHistory && (
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Performance history</Text>
            <PerformanceRow
              title='Last time'
              entry={performanceHistory.last}
              weightUnit={weightUnit}
              showOneRepMax={!isAssisted}
              styles={styles}
            />
            <PerformanceRow
              title='Best performance'
              entry={performanceHistory.best}
              weightUnit={weightUnit}
              showOneRepMax={!isAssisted}
              styles={styles}
            />
            <Text style={styles.inputHint}>
              Total attempts: {performanceHistory.totalAttempts}
            </Text>
          </View>
        )}
        {!loadingHistory && historyFailed && (
          <View style={styles.inputGroup}>
            <Text style={styles.historyText}>
              {performanceHistory
                ? "Showing this week only. Couldn't load older sessions."
                : "Couldn't load your past sessions"}
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              accessibilityRole='button'
              accessibilityLabel='Retry loading history'
              onPress={onRetryHistory}
            >
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}
        {!loadingHistory && !historyFailed && !performanceHistory && (
          <Text style={[styles.historyText, styles.inputGroup]}>
            No previous data for this exercise
          </Text>
        )}

        <View style={styles.warmupToggle}>
          <Text style={styles.warmupToggleText}>
            Warm-up set
          </Text>
          <Switch
            value={isWarmupSet}
            onValueChange={setIsWarmupSet}
            trackColor={{
              false: colors.surfaceBorder,
              true: colors.warning,
            }}
            thumbColor={isWarmupSet ? colors.textOnAccent : colors.textMuted}
            accessibilityLabel='Warm-up set'
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Reps in reserve (RIR, optional)</Text>
          <View style={ui.chipRow} accessibilityRole='radiogroup'>
            {RIR_SCALE.map((value) => {
              const selected = rir === value;
              return (
                <Chip
                  key={value}
                  label={String(value)}
                  selected={selected}
                  accessibilityRole='radio'
                  accessibilityLabel={`${value} ${value === 1 ? "rep" : "reps"} in reserve`}
                  onPress={() => setRir(selected ? null : value)}
                />
              );
            })}
          </View>
          <Text style={styles.inputHint}>
            {rir === null
              ? "How many more reps could you have done?"
              : repsInReserveLabel(rir)}
          </Text>
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Notes (optional)</Text>
          <TextInput
            style={[styles.input, styles.notesInput]}
            value={setNote}
            onChangeText={setSetNote}
            placeholder='e.g., felt strong'
            placeholderTextColor={colors.textMuted}
            accessibilityLabel='Set notes, optional'
            multiline
            numberOfLines={3}
          />
        </View>

      </ScrollView>
      <TouchableOpacity
        style={[styles.saveButton, !canSave && styles.saveButtonDisabled]}
        accessibilityRole='button'
        accessibilityLabel='Save set'
        accessibilityState={{ disabled: !canSave }}
        disabled={!canSave}
        onPress={save}
      >
        {isSavingSet ? (
          <ActivityIndicator color={colors.textOnAccent} />
        ) : (
          <Text style={styles.saveButtonText}>Save set</Text>
        )}
      </TouchableOpacity>
      {onDelete && (
        <TouchableOpacity
          style={styles.destructiveTextButton}
          accessibilityRole='button'
          onPress={onDelete}
        >
          <Text style={styles.destructiveTextButtonText}>Delete set</Text>
        </TouchableOpacity>
      )}
    </View>
  );
});

function PerformanceRow({
  title,
  entry,
  weightUnit,
  showOneRepMax,
  styles,
}: {
  readonly title: string;
  readonly entry: PerformanceEntry;
  readonly weightUnit: WeightUnit;
  readonly showOneRepMax: boolean;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element {
  const stats: [string, string | number][] = [
    ["Weight", `${kgToDisplay(entry.weight, weightUnit)}${weightUnit}`],
    ["Reps", entry.reps],
  ];
  if (showOneRepMax)
    stats.push(["Est. 1RM", `${kgToDisplay(entry.oneRepMax, weightUnit)}${weightUnit}`]);
  return (
    <View style={styles.performanceRow}>
      <View style={styles.performanceRowTitle}>
        <Text style={styles.performanceTitle}>{title}</Text>
        <Text style={styles.performanceCaption}>{formatDate(entry.date)}</Text>
      </View>
      {stats.map(([label, value]) => (
        <View key={label} style={styles.performanceStat}>
          <Figure style={styles.performanceStatValue}>{value}</Figure>
          <Text style={styles.performanceCaption}>{label}</Text>
        </View>
      ))}
    </View>
  );
}
