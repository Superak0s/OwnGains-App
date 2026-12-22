import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Linking,
} from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import {
  getStorageItem,
  setStorageItem,
  removeStorageItem,
} from "@shared/services/sqliteStorage";

import { supplementsApi } from "../services";
import {
  scheduleTimeReminder,
  cancelTimeReminder,
  cancelNextDoseReminder,
  saveSupplementReminderConfig,
  initializeSupplementNotifications,
} from "@shared/services/supplementReminders";
import type { SupplementSummary } from "../types";
import {
  MAX_DOSES_PER_DAY,
  formatInterval,
  parseTimeOfDay,
  supplementSettingsKey,
} from "../utils";
import { parseDecimal, toTimeString } from "@utils/format";
import TimeWheel from "@shared/components/TimeWheel";
import ModalSheet from "@shared/components/ModalSheet";
import { Button, Chip, Stepper, radius, space } from "@shared/components/ui";
import { useAlert } from "@shared/components/CustomAlert";
import {
  promptForAlarmPermissions,
  promptForExactAlarms,
} from "@shared/services/notifications";
import { useTheme } from "@shared/context/ThemeContext";
import { useAuth } from "@shared/context/AuthContext";
import type { ThemeColors } from "@shared/context/ThemeContext";
import { captureException, metric } from "@shared/services/crashReporting";
import { userFacingError } from "@shared/services/apiError";

type SupplementSettingsModalProps = {
  readonly visible: boolean;
  readonly supplement: SupplementSummary;
  readonly onClose: () => void;
  /** The message is shown by the parent screen: this component unmounts on save. */
  readonly onSaved?: (message?: string) => void;
};

type ValidationResult =
  | { valid: true; amount: number; intervalMinutes: number | null }
  | { valid: false };

export default function SupplementSettingsModal({
  visible,
  supplement,
  onClose,
  onSaved,
}: SupplementSettingsModalProps): React.JSX.Element | null {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { alert, AlertComponent } = useAlert();
  const { user } = useAuth();

  const [timeBasedEnabled, setTimeBasedEnabled] = useState(
    supplement.reminderEnabled,
  );
  const [reminderTime, setReminderTime] = useState(() =>
    parseTimeOfDay(supplement.reminderTime),
  );
  const [defaultAmount, setDefaultAmount] = useState(
    String(supplement.defaultAmount),
  );
  const [dosesPerDay, setDosesPerDay] = useState(supplement.dosesPerDay);
  const [intervalHours, setIntervalHours] = useState(
    supplement.doseIntervalMinutes
      ? String(Math.round((supplement.doseIntervalMinutes / 60) * 100) / 100)
      : "",
  );
  const [notificationType, setNotificationType] = useState("notification");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!visible) return;
    void loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the modal opens for a supplement
  }, [visible, supplement.id]);

  const settingsKey = (uid: string | number) =>
    supplementSettingsKey(supplement.id, uid);

  const applyStoredSettings = (raw: string) => {
    const stored = JSON.parse(raw) as {
      reminderTime?: string;
      notificationType?: string;
    };
    setNotificationType(stored.notificationType || "notification");
    if (!supplement.reminderTime && stored.reminderTime) {
      setReminderTime(parseTimeOfDay(stored.reminderTime));
    }
  };

  const loadLocalSettings = async () => {
    if (!user?.id) return;
    const raw = await getStorageItem(settingsKey(user.id));
    if (raw) applyStoredSettings(raw);
  };

  const loadSettings = async () => {
    setLoading(true);
    try {
      await loadLocalSettings();
    } catch (err) {
      console.error("Error loading supplement settings:", err);
      metric.count("supplements.settings_load_failed");
      captureException(err, { stage: "loadSupplementSettings" });
    } finally {
      setLoading(false);
    }
  };

  const validateForm = (): ValidationResult => {
    const amt = parseDecimal(defaultAmount);
    if (amt === null || amt <= 0) {
      alert(
        "Invalid amount",
        "Please enter a valid default amount.",
        [{ text: "OK" }],
        "error",
      );
      return { valid: false };
    }

    if (dosesPerDay <= 1 || !intervalHours.trim()) {
      return { valid: true, amount: amt, intervalMinutes: null };
    }
    const hours = parseDecimal(intervalHours);
    if (hours === null || hours <= 0 || hours > 24) {
      alert(
        "Invalid interval",
        "Time between doses must be between 0 and 24 hours, or left empty.",
        [{ text: "OK" }],
        "error",
      );
      return { valid: false };
    }
    return { valid: true, amount: amt, intervalMinutes: Math.round(hours * 60) };
  };

  const alarmPromptedRef = useRef(false);

  const ensureNotificationPermission = async (
    type = notificationType,
  ): Promise<boolean> => {
    const notifReady = await initializeSupplementNotifications();
    if (!notifReady) {
      alert(
        "Notifications required",
        "Turn on notifications for OwnGains in its app settings for reminders to work.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Open settings", onPress: () => void Linking.openSettings() },
        ],
        "warning",
      );
    } else if (type !== "alarm") {
      void promptForExactAlarms(alert, "supplement reminders");
    } else if (!alarmPromptedRef.current) {
      alarmPromptedRef.current = true;
      void promptForAlarmPermissions(alert);
    }
    return notifReady;
  };

  const selectNotificationType = (type: string) => {
    setNotificationType(type);
    if (type === "alarm") void ensureNotificationPermission(type);
  };

  const persistSettings = async (
    amt: number,
    intervalMinutes: number | null,
    timeStr: string,
    remindersOn: boolean,
  ) => {
    await supplementsApi.update(supplement.id, {
      defaultAmount: amt,
      dosesPerDay,
      doseIntervalMinutes: intervalMinutes,
      reminderEnabled: remindersOn,
      reminderTime: remindersOn ? timeStr : null,
    });
  };

  const persistLocalCache = async (
    userId: string,
    amt: number,
    timeStr: string,
    remindersOn: boolean,
  ) => {
    const stored = {
      timeBasedEnabled: remindersOn,
      reminderTime: timeStr,
      defaultAmount: amt,
      notificationType,
    };
    await setStorageItem(settingsKey(userId), JSON.stringify(stored));

    await saveSupplementReminderConfig(userId, {
      supplementId: supplement.id,
      name: supplement.name,
      unit: supplement.unit,
      defaultAmount: amt,
      timeBasedEnabled: remindersOn,
      reminderTime: timeStr,
      enabled: remindersOn,
      notificationType,
    });
  };

  const scheduleReminders = async (
    userId: string,
    amt: number,
    timeStr: string,
  ): Promise<boolean> => {
    const identifier = await scheduleTimeReminder(
      userId,
      supplement.id,
      supplement.name,
      amt,
      supplement.unit,
      timeStr,
      notificationType,
    );
    return identifier !== null;
  };

  const buildSuccessMessage = (timeStr: string, remindersOn: boolean): string =>
    remindersOn
      ? `${supplement.name} reminder settings saved! You'll be reminded daily at ${timeStr}.`
      : `${supplement.name} settings saved. Daily reminder is off.`;

  // `saving` is state, so `disabled` is not yet applied on a second tap while
  // the permission dialog is still resolving.
  const isSavingRef = useRef(false);

  const handleSave = async () => {
    if (isSavingRef.current) return;
    const validation = validateForm();
    if (!validation.valid) return;

    // Without a user id nothing would be persisted or scheduled, and the
    // success alert would say the opposite.
    const userId = user?.id == null ? null : String(user.id);
    if (!userId) {
      alert(
        "Not ready yet",
        "No profile is active right now. Try again in a moment.",
        [{ text: "OK" }],
        "error",
      );
      return;
    }

    isSavingRef.current = true;
    setSaving(true);
    try {
      // A refused notification permission must not throw away an unrelated dose
      // change: save what does not need notifications, and say what was skipped.
      const remindersOn =
        timeBasedEnabled && (await ensureNotificationPermission());
      // The dose timer is scheduled from the log button, which never prompts, so
      // the permission has to be asked for here.
      if (!timeBasedEnabled && validation.intervalMinutes !== null) {
        await initializeSupplementNotifications();
      }

      const timeStr = toTimeString(reminderTime);

      await persistSettings(
        validation.amount,
        validation.intervalMinutes,
        timeStr,
        remindersOn,
      );
      if (validation.intervalMinutes === null) {
        await cancelNextDoseReminder(userId, supplement.id);
      }
      await persistLocalCache(userId, validation.amount, timeStr, remindersOn);
      let scheduled = true;
      if (remindersOn) {
        scheduled = await scheduleReminders(userId, validation.amount, timeStr);
      } else {
        await cancelTimeReminder(userId, supplement.id);
      }

      if (!scheduled) {
        alert(
          "Warning",
          "Settings were saved, but the notification could not be scheduled. Please try again.",
          [{ text: "OK" }],
          "warning",
        );
        setSaving(false);
        return;
      }

      setTimeBasedEnabled(remindersOn);
      onSaved?.(buildSuccessMessage(timeStr, remindersOn));
    } catch (err) {
      alert(
        "Error",
        userFacingError(err, "Failed to save settings"),
        [{ text: "OK" }],
        "error",
      );
      setSaving(false);
    } finally {
      isSavingRef.current = false;
    }
  };

  const clearSupplementReminders = async (userId: string) => {
    // Cancelled first: if the update fails the OS-level reminder is already
    // off, rather than firing daily while the app believes it is disabled.
    await cancelTimeReminder(userId, supplement.id);
    await cancelNextDoseReminder(userId, supplement.id);
    await supplementsApi.update(supplement.id, {
      reminderEnabled: false,
      reminderTime: null,
    });
  };

  const clearLocalDisableState = async (userId: string) => {
    await removeStorageItem(settingsKey(userId));
    await saveSupplementReminderConfig(userId, {
      supplementId: supplement.id,
      name: supplement.name,
      unit: supplement.unit,
      defaultAmount: parseDecimal(defaultAmount) || supplement.defaultAmount,
      timeBasedEnabled: false,
      reminderTime: toTimeString(reminderTime),
      enabled: false,
    });
  };

  const performDisable = async () => {
    const userId = user?.id == null ? null : String(user.id);
    if (!userId) {
      alert(
        "Not ready yet",
        "No profile is active right now. Try again in a moment.",
        [{ text: "OK" }],
        "error",
      );
      return;
    }
    try {
      await clearSupplementReminders(userId);
      await clearLocalDisableState(userId);
      setTimeBasedEnabled(false);
      onSaved?.(`Reminders for ${supplement.name} have been turned off.`);
    } catch (err) {
      alert(
        "Error",
        userFacingError(err, "Failed"),
        [{ text: "OK" }],
        "error",
      );
    }
  };

  const handleDisable = () => {
    alert(
      "Disable reminders",
      `Turn off all reminders for ${supplement.name}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disable",
          style: "destructive",
          onPress: () => void performDisable(),
        },
      ],
      "warning",
    );
  };

  if (!visible) return null;

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      fullHeight={true}
      showCancelButton={false}
      showConfirmButton={false}
      title={`${supplement.icon || "💊"} ${supplement.name}`}
    >
      <View style={{ flex: 1 }}>
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size='large' color={colors.accent} />
          </View>
        ) : (
          <>
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.intro}>
                <Text style={styles.sectionTitle}>Reminder settings</Text>
                <Text style={styles.sectionSubtitle}>
                  Set up a daily reminder so you never miss a dose of{" "}
                  {supplement.name}.
                </Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {dosesPerDay > 1 ? "Amount per dose" : "Default amount"}
                </Text>
                <View style={styles.amountRow}>
                  <TextInput
                    style={styles.amountInput}
                    value={defaultAmount}
                    onChangeText={setDefaultAmount}
                    keyboardType='decimal-pad'
                    placeholder={String(supplement.defaultAmount)}
                    placeholderTextColor={colors.textMuted}
                  />
                  <Text style={styles.amountUnitText}>{supplement.unit}</Text>
                </View>
              </View>

              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionHeaderText}>
                    <Text style={styles.sectionTitle}>Doses per day</Text>
                    <Text style={styles.sectionSubtitle}>
                      Split the daily intake into several doses
                    </Text>
                  </View>
                  <Stepper
                    label='doses per day'
                    value={dosesPerDay}
                    onChange={setDosesPerDay}
                    min={1}
                    max={MAX_DOSES_PER_DAY}
                  />
                </View>

                {dosesPerDay > 1 && (
                  <View style={styles.sectionBody}>
                    <Text style={styles.sectionSubtitle}>
                      Time between doses (hours)
                    </Text>
                    <View style={styles.amountRow}>
                      <TextInput
                        style={styles.amountInput}
                        value={intervalHours}
                        onChangeText={setIntervalHours}
                        keyboardType='decimal-pad'
                        placeholder='No timer'
                        placeholderTextColor={colors.textMuted}
                        accessibilityLabel='Hours between doses'
                      />
                      <Text style={styles.amountUnitText}>h</Text>
                    </View>
                    <Text style={styles.sectionSubtitle}>
                      {(() => {
                        const hours = parseDecimal(intervalHours);
                        const total = (
                          dosesPerDay * (parseDecimal(defaultAmount) || 0)
                        ).toLocaleString();
                        return hours !== null && hours > 0
                          ? `${total} ${supplement.unit} a day. After each dose you'll get a notification when the next is due in ${formatInterval(Math.round(hours * 60))}.`
                          : `${total} ${supplement.unit} a day. Leave empty to take doses whenever you like.`;
                      })()}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionHeaderText}>
                    <Text style={styles.sectionTitle}>Time-based reminder</Text>
                    <Text style={styles.sectionSubtitle}>
                      Remind daily at a specific time
                    </Text>
                  </View>
                  <Switch
                    value={timeBasedEnabled}
                    onValueChange={setTimeBasedEnabled}
                    trackColor={{
                      false: colors.surfaceBorder,
                      true: colors.accent,
                    }}
                    thumbColor={timeBasedEnabled ? colors.textOnAccent : colors.textMuted}
                  />
                </View>

                {timeBasedEnabled && (
                  <View style={styles.sectionBody}>
                    <TimeWheel
                      value={reminderTime}
                      onChange={setReminderTime}
                    />
                  </View>
                )}
              </View>

              {timeBasedEnabled && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Notification type</Text>
                  <View style={styles.notifRow}>
                    {[
                      {
                        key: "notification",
                        label: "Notification",
                        desc: "Standard alert",
                      },
                      {
                        key: "alarm",
                        label: "Alarm",
                        desc: "Rings until dismissed",
                      },
                    ].map((opt) => (
                      <Chip
                        key={opt.key}
                        label={opt.label}
                        sub={opt.desc}
                        selected={notificationType === opt.key}
                        onPress={() => selectNotificationType(opt.key)}
                        accessibilityRole="radio"
                      />
                    ))}
                  </View>
                </View>
              )}

              {timeBasedEnabled && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Summary</Text>
                  <Text style={styles.sectionSubtitle}>
                    You'll be reminded to take {dosesPerDay > 1 && "the first dose of "}{supplement.name} daily at{" "}
                    {reminderTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
                  </Text>
                </View>
              )}

              {supplement.reminderEnabled && (
                <TouchableOpacity
                  accessibilityRole='button'
                  style={styles.disableBtn}
                  onPress={handleDisable}
                >
                  <Text style={styles.disableBtnText}>
                    Turn off all reminders
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>

            <View style={styles.footer}>
              <Button
                label={saving ? "Saving…" : "Save settings"}
                full
                onPress={() => void handleSave()}
                disabled={saving}
              />
            </View>
          </>
        )}

        {AlertComponent}
      </View>
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    loadingContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },

    content: { paddingBottom: space.lg },
    intro: { paddingBottom: space.lg },
    section: {
      paddingVertical: space.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
    },
    sectionHeaderText: { flex: 1 },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    sectionSubtitle: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textMuted,
      marginTop: 2,
    },
    sectionBody: { marginTop: space.lg, gap: space.sm },

    amountRow: {
      flexDirection: "row",
      marginTop: space.sm,
      gap: space.md,
      alignItems: "center",
    },
    amountInput: {
      flex: 1,
      backgroundColor: colors.inputBackground,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      fontSize: 20,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
      color: colors.textPrimary,
    },
    amountUnitText: { fontSize: 16, color: colors.textMuted },

    notifRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: space.sm,
      marginTop: space.md,
    },

    disableBtn: { minHeight: 44, justifyContent: "center" },
    disableBtnText: {
      fontSize: 16,
      color: colors.error,
      fontWeight: "600",
    },

    footer: {
      paddingTop: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
  });
