import React, { useState, useCallback, useMemo, useRef } from "react";
import ScreenTitle from "@shared/components/ScreenTitle";
import {
  View,
  StyleSheet,
  ScrollView,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { Figure, Text, TextInput } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { supplementsApi } from "./services";
import type { SupplementSummary, SupplementEntry } from "./services";
import QuickLogSupplement from "./components/QuickLogSupplement";
import SupplementSettingsModal from "./components/SupplementSettingsModal";
import ModalSheet from "@shared/components/ModalSheet";
import {
  Button,
  EmptyState,
  Metric,
  Placeholder,
  Row,
  SectionLabel,
  radius,
  space,
} from "@shared/components/ui";
import { useAlert } from "@shared/components/CustomAlert";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";
import { useAuth } from "@shared/context/AuthContext";
import {
  cancelTimeReminder,
  cancelNextDoseReminder,
  scheduleNextDoseReminder,
  removeSupplementReminderConfig,
  pruneOrphanedSupplementReminders,
  readSupplementReminderConfigs,
  saveSupplementReminderConfig,
  scheduleTimeReminder,
} from "@shared/services/supplementReminders";
import type { SupplementReminderConfig } from "@shared/services/supplementReminders";
import type { SupplementTemplate } from "./types";
import {
  allDosesTaken,
  formatCountdown,
  formatInterval,
  nextDoseAt,
  quickAmountsFor,
  supplementSettingsKey,
} from "./utils";
import {
  formatDate as formatDateUtil,
  formatClockTime,
  parseDecimal,
  toDateString,
} from "@utils/format";
import LocalOnlyNotice from "@shared/components/LocalOnlyNotice";
import { removeStorageItem } from "@shared/services/sqliteStorage";
import { captureException, metric } from "@shared/services/crashReporting";
import { userFacingError } from "@shared/services/apiError";
import { SCREEN_PADDING } from "@shared/layout";

// No doses or benefit claims: the user enters the amount from their own label.
const DEFAULT_SUPPLEMENT_TEMPLATES: SupplementTemplate[] = [
  { name: "Creatine", icon: "💪", unit: "g", color: "#6d28d9" },
  { name: "Protein", icon: "🥛", unit: "g", color: "#0ea5e9" },
  { name: "Vitamin D", icon: "☀️", unit: "IU", color: "#f59e0b" },
  { name: "Omega-3", icon: "🐟", unit: "mg", color: "#0891b2" },
  { name: "Magnesium", icon: "🧲", unit: "mg", color: "#059669" },
  { name: "Zinc", icon: "⚡", unit: "mg", color: "#dc2626" },
  { name: "Caffeine", icon: "☕", unit: "mg", color: "#78350f" },
];

export default function SupplementsScreen(): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { alert, AlertComponent } = useAlert();
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : null;

  const [supplements, setSupplements] = useState<SupplementSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [showAddSheet, setShowAddSheet] = useState(false);
  const [showTemplateSheet, setShowTemplateSheet] = useState(false);

  const [newName, setNewName] = useState("");
  const [newUnit, setNewUnit] = useState("g");
  const [newAmount, setNewAmount] = useState("5");
  const [newIcon, setNewIcon] = useState("💊");
  const [newColor, setNewColor] = useState<string>();
  const [saving, setSaving] = useState(false);
  // `saving` disables the buttons only after a re-render, too late for a fast double tap.
  const savingRef = useRef(false);

  const [quickLogSupplement, setQuickLogSupplement] =
    useState<SupplementSummary | null>(null);

  const [settingsSupplement, setSettingsSupplement] =
    useState<SupplementSummary | null>(null);

  const [historySupp, setHistorySupp] = useState<SupplementSummary | null>(
    null,
  );
  const [history, setHistory] = useState<SupplementEntry[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [showHistorySheet, setShowHistorySheet] = useState(false);

  const [now, setNow] = useState(() => new Date());

  const loadSupplements = useCallback(async (
    quiet = false,
  ): Promise<SupplementSummary[] | null> => {
    if (!quiet) setLoading(true);
    try {
      const res = await supplementsApi.list();
      setSupplements(res.supplements);
      setLoadError(null);
      if (userId)
        void pruneOrphanedSupplementReminders(
          userId,
          res.supplements.map((s) => s.id),
        );
      return res.supplements;
    } catch (err) {
      // Never show the empty state on a load error: a user with twenty supplements
      // must not be told they have none and invited to re-create them.
      console.error("Failed to load supplements:", err);
      metric.count("supplements.load_failed");
      captureException(err, { stage: "loadSupplements" });
      setLoadError(
        userFacingError(err, "Could not load your supplements."),
      );
      return null;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  // The tab stays mounted, so "taken today" goes stale across a focus change or midnight.
  useFocusEffect(
    useCallback(() => {
      void loadSupplements(true);
      setNow(new Date());
      let day = toDateString(new Date());
      const timer = setInterval(() => {
        const next = new Date();
        setNow(next);
        if (toDateString(next) !== day) {
          day = toDateString(next);
          void loadSupplements(true);
        }
      }, 30_000);
      return () => clearInterval(timer);
    }, [loadSupplements]),
  );

  const handleRefresh = () => {
    setRefreshing(true);
    void loadSupplements(true);
  };

  const openAddSheet = (template?: SupplementTemplate) => {
    setNewName(template?.name ?? "");
    setNewUnit(template?.unit ?? "g");
    setNewAmount(template ? "" : "5");
    setNewIcon(template?.icon ?? "💊");
    setNewColor(template?.color);
    setShowTemplateSheet(false);
    setShowAddSheet(true);
  };

  const handleAddCustom = async () => {
    if (!newName.trim()) {
      alert(
        "Missing name",
        "Please enter a supplement name.",
        [{ text: "OK" }],
        "warning",
      );
      return;
    }
    if (
      supplements.some(
        (existing) =>
          existing.name.toLowerCase() === newName.trim().toLowerCase(),
      )
    ) {
      alert(
        "Already added",
        `You already track "${newName.trim()}". Two entries with the same name mean two separate streaks and two reminders.`,
        [{ text: "OK" }],
        "warning",
      );
      return;
    }
    const amt = parseDecimal(newAmount);
    if (amt === null || amt <= 0) {
      alert(
        "Invalid amount",
        "Please enter a valid default amount.",
        [{ text: "OK" }],
        "error",
      );
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await supplementsApi.create({
        name: newName.trim(),
        unit: newUnit.trim() || "g",
        defaultAmount: amt,
        icon: newIcon || "💊",
        color: newColor,
      });
      setShowAddSheet(false);
      await loadSupplements(true);
    } catch (err) {
      alert(
        "Error",
        userFacingError(err, "Failed to add supplement"),
        [{ text: "OK" }],
        "error",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleLog = async (
    supp: SupplementSummary,
    amount: number,
    note: string,
    takenAt: string | null,
  ): Promise<boolean> => {
    try {
      await supplementsApi.log(supp.id, {
        amount,
        note: note || null,
        ...(takenAt && { takenAt }),
      });
      void reloadAndSyncReminder(supp.id);
      return true;
    } catch (err) {
      alert(
        "Log failed",
        userFacingError(err, "Could not log supplement"),
        [{ text: "OK" }],
        "error",
      );
      return false;
    }
  };

  const syncNextDoseReminder = async (supp: SupplementSummary) => {
    if (!userId) return;
    const due = nextDoseAt(supp);
    if (!due) {
      await cancelNextDoseReminder(userId, supp.id);
      return;
    }
    const config = (await readSupplementReminderConfigs(userId)).find(
      (c) => c.supplementId === supp.id,
    );
    await scheduleNextDoseReminder(
      userId,
      supp.id,
      supp.name,
      supp.defaultAmount,
      supp.unit,
      due,
      config?.notificationType,
    );
  };

  const reloadAndSyncReminder = async (suppId: number) => {
    const fresh = (await loadSupplements(true))?.find((s) => s.id === suppId);
    if (fresh) await syncNextDoseReminder(fresh);
  };

  const historyRequestRef = useRef(0);

  const openHistory = async (supp: SupplementSummary) => {
    const request = ++historyRequestRef.current;
    const isCurrent = () => request === historyRequestRef.current;
    setHistorySupp(supp);
    setShowHistorySheet(true);
    setHistoryLoading(true);
    try {
      const res = await supplementsApi.getLog(supp.id, 30);
      if (!isCurrent()) return;
      setHistory(res.entries);
      setHistoryError(null);
    } catch (err) {
      if (!isCurrent()) return;
      // Distinct from an empty log: "no entries yet" would be a lie, and the
      // user would have no way to retry.
      setHistory([]);
      setHistoryError(
        userFacingError(err, "Could not load the history."),
      );
    } finally {
      if (isCurrent()) setHistoryLoading(false);
    }
  };

  const performDeleteEntry = async (entry: SupplementEntry) => {
    try {
      await supplementsApi.deleteLogEntry(entry.supplementId, entry.id);
      removeHistoryEntry(entry.id);
      void reloadAndSyncReminder(entry.supplementId);
    } catch (err) {
      alert(
        "Error",
        userFacingError(err, "Failed"),
        [{ text: "OK" }],
        "error",
      );
    }
  };

  const removeHistoryEntry = (entryId: number) => {
    setHistory((prev) => prev.filter((e) => e.id !== entryId));
  };

  const handleDeleteEntry = (entry: SupplementEntry) => {
    alert(
      "Delete entry",
      `Remove the ${entry.amount}${historySupp?.unit ?? ""} entry from ${formatDate(entry.takenAt)}? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void performDeleteEntry(entry),
        },
      ],
      "warning",
    );
  };

  const performDeleteSupplement = async (supp: SupplementSummary) => {
    if (!userId) {
      alert(
        "Not ready yet",
        "No profile is active right now. Try again in a moment.",
        [{ text: "OK" }],
        "error",
      );
      return;
    }
    let reminderConfig: SupplementReminderConfig | undefined;
    try {
      reminderConfig = (await readSupplementReminderConfigs(userId)).find(
        (c) => c.supplementId === supp.id,
      );
      // Reminder first: a supplement deleted before its reminder config is
      // removed leaves the boot re-arm scheduling a daily notification for
      // something the app no longer knows about, with no UI to stop it.
      await cancelTimeReminder(userId, supp.id);
      await cancelNextDoseReminder(userId, supp.id);
      await removeSupplementReminderConfig(userId, supp.id);
      await supplementsApi.delete(supp.id);
      removeSupplementFromList(supp.id);
      void removeStorageItem(supplementSettingsKey(supp.id, userId));
    } catch (err) {
      try {
        if (reminderConfig) await restoreReminder(userId, reminderConfig);
        await syncNextDoseReminder(supp);
      } catch (restoreErr) {
        captureException(restoreErr, { stage: "restoreSupplementReminder" });
      }
      alert(
        "Error",
        userFacingError(err, "Failed"),
        [{ text: "OK" }],
        "error",
      );
    }
  };

  const restoreReminder = async (
    userId: string,
    config: SupplementReminderConfig,
  ) => {
    await saveSupplementReminderConfig(userId, config);
    if (config.enabled && config.timeBasedEnabled) {
      await scheduleTimeReminder(
        userId,
        config.supplementId,
        config.name,
        config.defaultAmount,
        config.unit,
        config.reminderTime,
        config.notificationType,
      );
    }
  };

  const removeSupplementFromList = (suppId: number) => {
    setSupplements((prev) => prev.filter((s) => s.id !== suppId));
  };

  const handleDeleteSupplement = (supp: SupplementSummary) => {
    alert(
      `Delete ${supp.name}?`,
      "This will permanently delete the supplement and all its history.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void performDeleteSupplement(supp),
        },
      ],
      "error",
    );
  };

  const formatDate = (iso: string) =>
    formatDateUtil(iso, { month: "short", day: "numeric" }) +
    " " +
    formatClockTime(iso, { hour: "2-digit", minute: "2-digit" });

  const alreadyAdded = (template: SupplementTemplate) =>
    supplements.some(
      (s) => s.name.toLowerCase() === template.name.toLowerCase(),
    );

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size='large' color={colors.accent} />
          <Text style={styles.loadingText}>Loading supplements…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const takenTodayCount = supplements.filter(allDosesTaken).length;
  const supplementNoun =
    supplements.length === 1 ? "supplement" : "supplements";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent}
          />
        }
        data={supplements}
        keyExtractor={(supp) => String(supp.id)}
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <ScreenTitle
                title='Supplements'
                subtitle={supplements.length === 0 ? "No supplements yet" : null}
                style={{ marginBottom: 0 }}
              />
              <Button
                label="Add"
                variant="quiet"
                onPress={() => setShowTemplateSheet(true)}
              />
            </View>

            {supplements.length > 0 && (
              <View style={styles.summary}>
                <Metric
                  label="Taken today"
                  value={String(takenTodayCount)}
                  unit={`of ${supplements.length} ${supplementNoun}`}
                />
              </View>
            )}

            <LocalOnlyNotice
              feature="supplements"
              detail="Your supplements and their history are stored on this phone only. Back them up from Settings."
            />

            {loadError && (
              <EmptyState
                title="Could not load supplements"
                text={loadError}
                style={styles.emptyState}
              >
                <Button label="Try again" onPress={() => void loadSupplements()} />
              </EmptyState>
            )}

            {!loadError && supplements.length === 0 && (
              <EmptyState
                title="No supplements yet"
                text="Add supplements to track your daily intake and set reminders."
                style={styles.emptyState}
              >
                <Button
                  label="Add your first supplement"
                  onPress={() => setShowTemplateSheet(true)}
                />
              </EmptyState>
            )}
          </>
        }
        renderItem={({ item: supp, index }) => (
          <SupplementCard
            supplement={supp}
            first={index === 0}
            last={index === supplements.length - 1}
            colors={colors}
            now={now}
            onLog={() => setQuickLogSupplement(supp)}
            onHistory={() => openHistory(supp)}
            onSettings={() => setSettingsSupplement(supp)}
            onDelete={() => handleDeleteSupplement(supp)}
          />
        )}
      />

      {quickLogSupplement && (
        <QuickLogSupplement
          visible={!!quickLogSupplement}
          onClose={() => setQuickLogSupplement(null)}
          onLog={(amount, note, takenAt) => {
            void handleLog(quickLogSupplement, amount, note, takenAt);
          }}
          supplementName={quickLogSupplement.name}
          subtitle={
            quickLogSupplement.dosesPerDay > 1
              ? `Dose ${Math.min(quickLogSupplement.dosesToday + 1, quickLogSupplement.dosesPerDay)} of ${quickLogSupplement.dosesPerDay} today`
              : undefined
          }
          unit={quickLogSupplement.unit}
          icon={quickLogSupplement.icon || "💊"}
          defaultAmount={quickLogSupplement.defaultAmount}
          quickAmounts={quickAmountsFor(quickLogSupplement.defaultAmount)}
        />
      )}

      <ModalSheet
        visible={showTemplateSheet}
        onClose={() => setShowTemplateSheet(false)}
        showCancelButton={false}
        showConfirmButton={false}
        title="Add supplement"
        subtitle="Pick a template or create your own"
      >
        <ScrollView
          style={{ maxHeight: 440 }}
          showsVerticalScrollIndicator={false}
        >
          {DEFAULT_SUPPLEMENT_TEMPLATES.map((t) => {
            const added = alreadyAdded(t);
            return (
              <TouchableOpacity
                accessibilityRole='button'
                key={t.name}
                style={styles.templateRow}
                onPress={() => !added && openAddSheet(t)}
                disabled={added || saving}
              >
                <Text style={styles.templateIcon}>{t.icon}</Text>
                <Text
                  style={[
                    styles.templateName,
                    added && styles.templateNameAdded,
                  ]}
                >
                  {t.name}
                </Text>
                {added ? (
                  <Text style={styles.templateAdded}>Added</Text>
                ) : (
                  <Icon name="plus" color={colors.accent} />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Button
          label="Create custom supplement"
          variant="quiet"
          full
          style={styles.customButton}
          onPress={() => openAddSheet()}
        />
      </ModalSheet>

      <ModalSheet
        visible={showAddSheet}
        onClose={() => setShowAddSheet(false)}
        showCancelButton={false}
        showConfirmButton={false}
        title="Custom supplement"
      >
        <View style={styles.formRow}>
          <TextInput
            style={[
              styles.formInput,
              { width: 60, textAlign: "center", fontSize: 28 },
            ]}
            value={newIcon}
            onChangeText={setNewIcon}
            placeholder='💊'
            // Counted in UTF-16 units, so a compound emoji (🧘‍♂️ is 5) needs
            // headroom or it is truncated to an unpaired surrogate.
            // ponytail: a grapheme-aware cap needs Intl.Segmenter, which Hermes
            // may not include. 8 units covers every emoji in the templates.
            maxLength={8}
            accessibilityLabel='Supplement icon'
          />
          <TextInput
            style={[styles.formInput, { flex: 1 }]}
            value={newName}
            onChangeText={setNewName}
            placeholder='Supplement name'
            accessibilityLabel='Supplement name'
            maxLength={40}
            autoFocus
          />
        </View>

        <View style={styles.formRow}>
          <View style={{ flex: 1 }}>
            <SectionLabel>Default amount</SectionLabel>
            <TextInput
              style={styles.formInput}
              value={newAmount}
              onChangeText={setNewAmount}
              keyboardType='decimal-pad'
              placeholder='As on label'
              accessibilityLabel='Dose amount'
              maxLength={8}
            />
          </View>
          <View style={{ flex: 1 }}>
            <SectionLabel>Unit</SectionLabel>
            <TextInput
              style={styles.formInput}
              value={newUnit}
              onChangeText={setNewUnit}
              placeholder='g'
              accessibilityLabel='Dose unit'
              maxLength={12}
              autoCapitalize='none'
            />
          </View>
        </View>

        <View style={styles.sheetButtons}>
          <Button
            label="Cancel"
            variant="quiet"
            style={{ flex: 1 }}
            onPress={() => setShowAddSheet(false)}
          />
          <Button
            label={saving ? "Saving…" : "Add supplement"}
            style={{ flex: 2 }}
            onPress={() => void handleAddCustom()}
            disabled={saving}
          />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={showHistorySheet}
        onClose={() => setShowHistorySheet(false)}
        showCancelButton={false}
        showConfirmButton={false}
        title={`${historySupp?.icon || "💊"} ${historySupp?.name ?? ""} history`}
        subtitle="Last 30 entries"
      >
        {historyLoading && (
          <View style={{ paddingVertical: 40, alignItems: "center" }}>
            <ActivityIndicator color={colors.accent} />
          </View>
        )}
        {!historyLoading && historyError && (
          <Placeholder
            text={historyError}
            action={{
              label: "Try again",
              onPress: () => {
                if (historySupp) void openHistory(historySupp);
              },
            }}
          />
        )}
        {!historyLoading && !historyError && history.length === 0 && (
          <Placeholder text="No entries yet" />
        )}
        {!historyLoading && !historyError && history.length > 0 && (
          <ScrollView
            style={{ maxHeight: 420 }}
            showsVerticalScrollIndicator={false}
          >
            {history.map((entry, i) => (
              <Row
                key={entry.id}
                title={formatDate(entry.takenAt)}
                meta={entry.note || undefined}
                value={`${entry.amount} ${historySupp?.unit ?? ""}`}
                last={i === history.length - 1}
                onDelete={() => handleDeleteEntry(entry)}
                deleteLabel="Delete supplement entry"
              />
            ))}
          </ScrollView>
        )}
      </ModalSheet>

      {settingsSupplement && (
        <SupplementSettingsModal
          visible={!!settingsSupplement}
          supplement={settingsSupplement}
          onClose={() => setSettingsSupplement(null)}
          onSaved={(message) => {
            setSettingsSupplement(null);
            void loadSupplements(true);
            // Shown from the screen, not the modal: the modal unmounts in the
            // same tick, taking its own alert with it.
            if (message) alert("Saved", message, [{ text: "OK" }], "success");
          }}
        />
      )}

      {AlertComponent}
    </SafeAreaView>
  );
}

interface SupplementCardProps {
  readonly supplement: SupplementSummary;
  readonly first: boolean;
  readonly last: boolean;
  readonly colors: ThemeColors;
  readonly now: Date;
  readonly onLog: () => void;
  readonly onHistory: () => void;
  readonly onSettings: () => void;
  readonly onDelete: () => void;
}

function SupplementCard({
  supplement: s,
  first,
  last,
  colors,
  now,
  onLog,
  onHistory,
  onSettings,
  onDelete,
}: SupplementCardProps) {
  const styles = useMemo(() => cardStyles(colors), [colors]);
  const [expanded, setExpanded] = useState(false);
  const multiDose = s.dosesPerDay > 1;
  const done = allDosesTaken(s);
  const nextDose = nextDoseAt(s, now);
  const intervalNote = s.doseIntervalMinutes
    ? `, every ${formatInterval(s.doseIntervalMinutes)}`
    : "";
  const doseUnit = multiDose
    ? `${s.unit} × ${s.dosesPerDay}/day${intervalNote}`
    : s.unit;
  const doseSummary = `${s.defaultAmount} ${doseUnit}`;
  let doneLabel = s.takenToday ? ", taken today" : "";
  if (multiDose) doneLabel = `, ${s.dosesToday} of ${s.dosesPerDay} doses taken today`;

  return (
    <View style={[styles.card, first ? styles.cardFirst : styles.cardRule, last && styles.cardLast]}>
      <TouchableOpacity
        style={styles.mainRow}
        onPress={() => setExpanded((v) => !v)}
        activeOpacity={0.8}
        accessibilityRole='button'
        accessibilityLabel={`${s.name}, ${doseSummary}${doneLabel}`}
        accessibilityHint='Shows this supplement’s actions'
        accessibilityState={{ expanded }}
      >
        <Text style={styles.icon}>{s.icon || "💊"}</Text>

        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {s.name}
          </Text>
          <Text style={styles.meta} numberOfLines={2}>
            <Figure style={styles.dose}>{s.defaultAmount}</Figure> {doseUnit}
            {s.streak > 0 ? `, ${s.streak} day streak` : ""}
            {s.reminderEnabled ? ", reminder on" : ""}
          </Text>
          {multiDose && (
            <View style={styles.doseRow}>
              <View style={styles.doseDots}>
                {Array.from({ length: s.dosesPerDay }, (_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.doseDot,
                      i < s.dosesToday && {
                        backgroundColor: s.color ?? colors.accent,
                      },
                    ]}
                  />
                ))}
              </View>
              <Text style={styles.doseText}>
                <Figure>
                  {s.dosesToday}/{s.dosesPerDay}
                </Figure>
                {nextDose
                  ? `, next in ${formatCountdown(nextDose.getTime() - now.getTime())}`
                  : ""}
              </Text>
            </View>
          )}
        </View>

        {done ? (
          <View style={styles.taken}>
            <Icon name="check" size={18} color={colors.success} />
            <Text style={styles.takenText}>Done</Text>
          </View>
        ) : (
          <Button
            label="Log"
            variant="quiet"
            style={nextDose && styles.logWaiting}
            onPress={onLog}
            accessibilityLabel={
              nextDose
                ? `Log ${s.name} early, next dose due in ${formatCountdown(nextDose.getTime() - now.getTime())}`
                : `Log ${s.name}`
            }
          />
        )}
        <Icon
          name={expanded ? "chevronUp" : "chevronDown"}
          size={16}
          color={colors.textMuted}
        />
      </TouchableOpacity>

      {expanded && (
        <View style={styles.actions}>
          {done && (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={onLog}
              accessibilityRole='button'
              accessibilityLabel={`Log another dose of ${s.name}`}
            >
              <Text style={styles.actionLabel}>Log again</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onHistory}
            accessibilityRole='button'
            accessibilityLabel={`${s.name} history`}
          >
            <Text style={styles.actionLabel}>History</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onSettings}
            accessibilityRole='button'
            accessibilityLabel={`${s.name} reminder settings`}
          >
            <Text style={styles.actionLabel}>Settings</Text>
          </TouchableOpacity>
          {/* Separated from Settings, which sits next to it and is the most
              used action: an irreversible delete a thumb-width away. */}
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionDelete]}
            onPress={onDelete}
            accessibilityRole='button'
            accessibilityLabel={`Delete ${s.name}`}
          >
            <Text style={[styles.actionLabel, { color: colors.error }]}>
              Delete
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const cardStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, paddingHorizontal: space.lg },
    cardFirst: {
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
    },
    cardLast: {
      borderBottomLeftRadius: radius.lg,
      borderBottomRightRadius: radius.lg,
    },
    cardRule: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    mainRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: space.md,
      gap: space.md,
    },
    icon: { fontSize: 28 },
    info: { flex: 1, gap: 2 },
    name: { fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    meta: { fontSize: 14, color: colors.textMuted },
    dose: { fontSize: 16, color: colors.textPrimary },
    taken: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 44,
      gap: space.xs,
    },
    takenText: { fontSize: 14, fontWeight: "600", color: colors.success },
    logWaiting: { backgroundColor: "transparent" },
    doseRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: space.sm,
      marginTop: space.xs,
    },
    doseDots: { flexDirection: "row", gap: space.xs },
    doseDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.separator,
    },
    doseText: { fontSize: 14, color: colors.textSecondary },
    actions: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: space.xl,
      paddingBottom: space.xs,
    },
    actionBtn: { minHeight: 44, minWidth: 44, justifyContent: "center" },
    actionDelete: { marginLeft: "auto" },
    actionLabel: { fontSize: 14, fontWeight: "600", color: colors.accent },
  });

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    scroll: { flex: 1 },
    scrollContent: SCREEN_PADDING,
    loadingContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: space.lg,
    },
    loadingText: { fontSize: 16, color: colors.textMuted },

    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: space.lg,
    },
    summary: { marginBottom: space.lg },
    emptyState: { paddingVertical: 60 },

    templateRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      paddingVertical: space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    templateIcon: { fontSize: 28 },
    templateName: {
      flex: 1,
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    templateNameAdded: { color: colors.textMuted },
    templateAdded: { fontSize: 14, fontWeight: "600", color: colors.success },
    customButton: { marginTop: space.lg },

    formRow: { flexDirection: "row", gap: space.md, marginBottom: space.lg },
    formInput: {
      backgroundColor: colors.inputBackground,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      borderRadius: radius.md,
      padding: space.md,
      fontSize: 16,
      color: colors.textPrimary,
    },
    sheetButtons: { flexDirection: "row", gap: space.md },
  });
