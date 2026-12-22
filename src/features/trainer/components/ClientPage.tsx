import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { Bar, Button, Row, SectionLabel, radius, space } from "@shared/components/ui";
import ModalSheet from "@shared/components/ModalSheet";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { reportAndReturn } from "@shared/services/crashReporting";
import { userFacingError } from "@shared/services/apiError";
import { useMessages } from "@features/messages/MessagesContext";
import UniversalCalendar from "@shared/components/UniversalCalendar";
import ScheduleWidget from "@features/schedule/ScheduleWidget";
import { sharingApi } from "@features/friends/services";
import { programSplits } from "@features/friends/utils";
import { makeProgramApi } from "@features/plan/services/programApiFactory";
import { traineeFetch } from "@shared/services/traineeFetch";
import { PERMISSION_GROUPS, PERMISSION_TYPES } from "@features/friends/components/FriendPermissions";
import type { PermissionType, SessionRecord } from "@features/friends/types";
import SessionDetailsSheet, {
  loadFriendSessionDetails,
} from "@features/friends/components/SessionDetailsSheet";
import { sessionTitle } from "@shared/components/SessionDetails";
import { dayLabel } from "@utils/dayCarryOver";
import { formatDate, toDateString } from "@utils/format";
import { EMPTY_WORKOUT_TITLE } from "@features/workout/utils";
import type { ClientSummary } from "../types";
import type { CustomWorkout, DayChoice } from "../utils/sessionStart";
import { sessionOrigin, weeklyTarget } from "../utils/roster";
import { STORAGE_KEYS } from "@shared/services/storage";
import type { WidgetInstance } from "@shared/types";
import { useWidgets, useWidgetBoard } from "@shared/context/hooks/useWidgets";
import WidgetsPanel from "@shared/components/widgets/WidgetsPanel";
import WidgetGallery from "@shared/components/widgets/WidgetGallery";
import WidgetEditButton from "@shared/components/widgets/WidgetEditButton";
import { WidgetEditHeader } from "@shared/components/widgets/WidgetBoardChrome";
import { CLIENT_PAGE_WIDGET_REGISTRY, DEFAULT_CLIENT_PAGE_WIDGETS, type ClientPageWidgetType } from "../widgets";
import { clientStatusLine } from "./ClientRow";
import { getDeviceKey, safetyCode } from "../utils/trackingCrypto";


interface ClientPageProps {
  readonly client: ClientSummary | null;
  readonly trainerId: string;
  readonly now: Date;
  readonly onClose: () => void;
  /** Called with null to run the client's own plan, on `split` when given. */
  readonly onStartSession: (client: ClientSummary, start: CustomWorkout | null, split?: string) => void;
  readonly dayChoices: readonly DayChoice[];
  readonly splitChoices: readonly string[];
  readonly onSendProgram: (client: ClientSummary, splits: string[]) => void;
  readonly onEditProgram: (client: ClientSummary) => void;
  readonly onRemoveClient: (client: ClientSummary) => void;
  readonly onAskTracking: (client: ClientSummary) => void;
  readonly onError: (message: string) => void;
}

export default function ClientPage({
  client,
  trainerId,
  now,
  onClose,
  onStartSession,
  dayChoices,
  splitChoices,
  onSendProgram,
  onEditProgram,
  onRemoveClient,
  onAskTracking,
  onError,
}: ClientPageProps): React.JSX.Element {
  const { available: messagesAvailable, openConversation } = useMessages();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [sessions, setSessions] = useState<SessionRecord[] | null>(null);
  const [selected, setSelected] = useState<SessionRecord | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [picking, setPicking] = useState<"root" | "mine" | "client" | null>(null);
  const [clientSplits, setClientSplits] = useState<string[]>([]);
  const [sendSplits, setSendSplits] = useState<string[] | null>(null);
  const [ownCode, setOwnCode] = useState<string | null>(null);
  const [granted, setGranted] = useState<PermissionType[] | null>(null);
  const clientIdRef = useRef<string | null>(null);
  const board = useWidgets<ClientPageWidgetType>(trainerId || null, {
    registry: CLIENT_PAGE_WIDGET_REGISTRY,
    defaults: DEFAULT_CLIENT_PAGE_WIDGETS,
    storageKey: STORAGE_KEYS.TRAINER_CLIENT_PAGE_WIDGETS,
  });
  const widgetBoard = useWidgetBoard(board.addWidget, { onError, pullEnabled: false });
  const { setEditMode } = widgetBoard;
  useEffect(() => setEditMode(false), [client, setEditMode]);
  clientIdRef.current = client?.userId ?? null;

  useEffect(() => {
    setSessions(null);
    setSelected(null);
    setSelectedDate(null);
    setPicking(null);
    setSendSplits(null);
    setClientSplits([]);
    setGranted(null);
    if (!client) return;
    let active = true;
    void sharingApi
      .getReceivedPermissions()
      .then((all) =>
        all.filter((p) => String(p.fromUserId) === client.userId).map((p) => p.permissionType),
      )
      .catch(reportAndReturn([] as PermissionType[], { stage: "clientPermissions" }))
      .then((types) => {
        if (active) setGranted(types);
      });
    if (client.hasTrackingAccess) {
      void getDeviceKey().then((k) => {
        if (active) setOwnCode(safetyCode([k.publicKey]));
      });
    }
    void makeProgramApi(traineeFetch(client.userId))
      .fetchSavedProgram()
      .then((program) => (program?.days?.length ? programSplits(program) : []))
      .catch(reportAndReturn([] as string[], { stage: "clientProgram" }))
      .then((splits) => {
        if (active) setClientSplits(splits);
      });
    void sharingApi
      .getFriendSessions(client.userId)
      .then((rows) => rows as SessionRecord[])
      .catch(reportAndReturn([] as SessionRecord[], { stage: "clientSessions" }))
      .then((rows) => {
        if (active) setSessions(rows);
      });
    return () => {
      active = false;
    };
  }, [client]);

  const openSession = async (session: SessionRecord) => {
    if (!client) return;
    const { userId } = client;
    try {
      const details = await loadFriendSessionDetails(userId, session.id);
      if (clientIdRef.current === userId) setSelected(details);
    } catch (error) {
      const message = userFacingError(error, "Couldn't load that session.");
      if (clientIdRef.current === userId) onError(message);
    }
  };

  if (!client) return <ModalSheet visible={false} onClose={onClose} />;

  const choiceRow = (label: string, hint: string, onPress: () => void, disabled = false) => (
    <TouchableOpacity
      key={label}
      style={[styles.choice, disabled && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={label}
      accessibilityHint={hint}
    >
      <Row title={label} meta={hint} last right={<Icon name="chevronRight" color={colors.textMuted} />} />
    </TouchableOpacity>
  );

  const sessionsOn = (date: string) =>
    (sessions ?? []).filter((s) => s.startTime !== undefined && toDateString(new Date(s.startTime)) === date);
  const onDatePress = (date: Date) => {
    const onDay = sessionsOn(toDateString(date));
    if (onDay.length === 1) void openSession(onDay[0]);
    setSelectedDate(onDay.length > 1 ? toDateString(date) : null);
  };
  const isGranted = (type: PermissionType) => granted?.includes(type) ?? false;

  const target = weeklyTarget(client.activeProgramDayCount);

  const renderWidget = (w: WidgetInstance<ClientPageWidgetType>): React.ReactNode => {
    switch (w.type) {
      case "progress":
        return target === null ? (
          <>
            <View style={styles.headline}>
              <Figure style={styles.bigNumber}>{client.sessionsThisWeek}</Figure>
              <Text style={styles.unit}>sessions this week</Text>
            </View>
            <Text style={styles.line}>No active program, so no target.</Text>
          </>
        ) : (
          <View accessible accessibilityLabel={`${client.sessionsThisWeek} of ${target} sessions this week`}>
            <View style={styles.headline}>
              <Figure style={styles.bigNumber}>{client.sessionsThisWeek}</Figure>
              <Text style={styles.unit}>{`of ${target} sessions`}</Text>
            </View>
            <Bar pct={(client.sessionsThisWeek / target) * 100} tone={colors.accent} />
          </View>
        );
      case "client_week":
        return <ScheduleWidget client={client} />;
      case "recent_sessions":
        return (
          <>
            {sessions === null && <ActivityIndicator color={colors.accent} accessibilityLabel="Loading sessions" />}
            {sessions?.length === 0 && <Text style={styles.line}>No sessions yet</Text>}
            {sessions !== null && sessions.length > 0 && (
              <UniversalCalendar
                hasDataOnDate={(date) => sessionsOn(toDateString(date)).length > 0}
                onDatePress={onDatePress}
                legendText="Workout day"
              />
            )}
            {selectedDate !== null && sessionsOn(selectedDate).map((s) => {
              const tag = sessionOrigin(s, trainerId) === "with_you" ? "with you" : "on their own";
              const title = sessionTitle(s) || dayLabel(s.dayNumber);
              return (
                <TouchableOpacity
                  key={String(s.id)}
                  style={styles.choice}
                  onPress={() => void openSession(s)}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}, ${tag}. Open details`}
                >
                  <Row
                    title={title}
                    meta={s.startTime === undefined ? undefined : formatDate(new Date(s.startTime))}
                    last
                    right={<Text style={styles.line}>{tag}</Text>}
                  />
                </TouchableOpacity>
              );
            })}
          </>
        );
      case "permissions":
        return granted === null ? (
          <ActivityIndicator color={colors.accent} accessibilityLabel="Loading permissions" />
        ) : (
          <View style={styles.groups}>
            {PERMISSION_GROUPS.map(({ label, types }) => (
              <View key={label}>
                <SectionLabel>{label}</SectionLabel>
                {PERMISSION_TYPES.filter((p) => types.includes(p.type)).map(({ type, title, receivedTitle }) => (
                  <View
                    key={type}
                    style={styles.choice}
                    accessible
                    accessibilityLabel={`${receivedTitle ?? title}, ${isGranted(type) ? "granted" : "not granted"}`}
                  >
                    <Row
                      title={receivedTitle ?? title}
                      meta={
                        isGranted(type)
                          ? `${client.username} has granted you this.`
                          : `${client.username} hasn't granted you this.`
                      }
                      last
                      right={
                        <Text style={[styles.line, isGranted(type) && { color: colors.success }]}>
                          {isGranted(type) ? "Granted" : "Not yet"}
                        </Text>
                      }
                    />
                  </View>
                ))}
              </View>
            ))}
          </View>
        );
      case "tracking":
        return !client.hasTrackingAccess ? (
          <Button
            label="Ask for Tracking Access"
            variant="quiet"
            onPress={() => onAskTracking(client)}
            accessibilityLabel={`Ask ${client.username} for Tracking Access`}
          />
        ) : (
          <Text style={styles.line}>
            {ownCode
              ? `Safety code ${ownCode}. ${client.username} sees it under your Tracking Access in Friends. If it matches, only this phone can read their data. Their tracking is in the Track tab.`
              : "Their tracking is in the Track tab."}
          </Text>
        );
    }
  };

  return (
    <>
      <ModalSheet
        visible={selected === null}
        onClose={onClose}
        title={client.username}
        fullHeight
        scrollable
        showCancelButton={false}
        showConfirmButton={false}
      >
        <Text style={[styles.line, styles.status]}>{clientStatusLine(client, now)}</Text>

        <Button
          label={picking ? "Cancel" : "Start session"}
          variant={picking || sendSplits ? "quiet" : "primary"}
          full
          onPress={() => {
            setSendSplits(null);
            setPicking((p) => (p ? null : "root"));
          }}
          accessibilityLabel={picking ? "Cancel starting a session" : `Start a session for ${client.username}`}
        />

        {picking && (
          <View style={styles.picker}>
            {picking === "root" ? (
              <>
                <SectionLabel>Start which workout?</SectionLabel>
                {choiceRow(
                  `${client.username}'s program`,
                  clientSplits.length > 0 ? "Pick one of their splits" : "Run their current plan",
                  () => (clientSplits.length > 0 ? setPicking("client") : onStartSession(client, null)),
                )}
                {choiceRow(
                  "My program",
                  dayChoices.length > 0 ? "Pick one of your days" : "Load a program of your own first",
                  () => setPicking("mine"),
                  dayChoices.length === 0,
                )}
                {choiceRow(EMPTY_WORKOUT_TITLE, "Add exercises as you go", () =>
                  onStartSession(client, { dayTitle: EMPTY_WORKOUT_TITLE, exercises: [] }),
                )}
              </>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.pickerBack}
                  onPress={() => setPicking("root")}
                  accessibilityRole="button"
                  accessibilityLabel="Back to workout choices"
                >
                  <Icon name="chevronLeft" size={16} />
                  <Text style={styles.pickerTitle}>
                    {picking === "mine" ? "My program" : `${client.username}'s program`}
                  </Text>
                </TouchableOpacity>
                {picking === "mine"
                  ? dayChoices.map((d) =>
                      choiceRow(d.label, `${d.start.exercises.length} exercises`, () =>
                        onStartSession(client, d.start),
                      ),
                    )
                  : clientSplits.map((split) =>
                      choiceRow(split, "Run this split", () => onStartSession(client, null, split)),
                    )}
              </>
            )}
          </View>
        )}

        <View style={styles.actions}>
          <Button
            label={sendSplits ? "Cancel" : "Send program"}
            variant="quiet"
            size="sm"
            style={styles.action}
            onPress={() => {
              setPicking(null);
              if (splitChoices.length > 1) setSendSplits((s) => (s ? null : [...splitChoices]));
              else onSendProgram(client, [...splitChoices]);
            }}
            accessibilityLabel={sendSplits ? "Cancel sending your program" : `Send ${client.username} your program`}
          />
          <Button
            label="Edit program"
            variant="quiet"
            size="sm"
            style={styles.action}
            onPress={() => onEditProgram(client)}
            accessibilityLabel={`Edit ${client.username}'s program`}
          />
          {messagesAvailable && (
            <Button
              label="Message"
              variant="quiet"
              size="sm"
              style={styles.action}
              onPress={() => openConversation({ userUuid: client.userId, username: client.username })}
              accessibilityLabel={`Message ${client.username}`}
            />
          )}
        </View>

        {sendSplits && (
          <View style={styles.picker}>
            <SectionLabel>Send which splits?</SectionLabel>
            {splitChoices.map((name) => {
              const checked = sendSplits.includes(name);
              return (
                <TouchableOpacity
                  key={name}
                  style={styles.choice}
                  onPress={() =>
                    setSendSplits((s) => (checked ? s!.filter((n) => n !== name) : [...s!, name]))
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={name}
                >
                  <Row
                    title={name}
                    last
                    right={
                      <View style={[styles.box, checked && { borderColor: colors.accent }]}>
                        {checked && <Icon name="check" size={18} color={colors.accent} />}
                      </View>
                    }
                  />
                </TouchableOpacity>
              );
            })}
            <Button
              label={`Send ${sendSplits.length} split${sendSplits.length === 1 ? "" : "s"}`}
              full
              style={styles.sendSplits}
              disabled={sendSplits.length === 0}
              onPress={() => {
                onSendProgram(client, splitChoices.filter((n) => sendSplits.includes(n)));
                setSendSplits(null);
              }}
              accessibilityLabel={`Send ${sendSplits.length} split${sendSplits.length === 1 ? "" : "s"} to ${client.username}`}
            />
          </View>
        )}

        <WidgetEditHeader editMode={widgetBoard.editMode} onDone={() => widgetBoard.setEditMode(false)} />
        <WidgetsPanel
          widgets={board.widgets}
          editMode={widgetBoard.editMode}
          onCycleSize={board.cycleWidgetSize}
          onRemove={board.removeWidget}
          onReorder={board.reorderWidgets}
          onCustomize={board.customizeWidget}
          renderContent={renderWidget}
          getCardBackgroundColor={() => colors.background}
          registry={CLIENT_PAGE_WIDGET_REGISTRY}
        />
        {board.isLoaded && (
          <WidgetEditButton
            onPress={widgetBoard.openGallery}
            editMode={widgetBoard.editMode}
            onDone={() => widgetBoard.setEditMode(false)}
          />
        )}

        <TouchableOpacity
          style={styles.remove}
          onPress={() => onRemoveClient(client)}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${client.username} as a client`}
        >
          <Text style={styles.removeText}>Remove client</Text>
        </TouchableOpacity>
      </ModalSheet>
      <WidgetGallery
        visible={widgetBoard.galleryVisible}
        onClose={widgetBoard.closeGallery}
        availableWidgets={board.availableToAdd}
        onAddWidget={widgetBoard.add}
        hasPlacedWidgets={board.widgets.length > 0}
        onEditWidgets={widgetBoard.editWidgets}
        onRestoreDefaults={board.resetToDefaults}
        pullHint={false}
      />
      <SessionDetailsSheet
        session={selected}
        visible={selected !== null}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    line: { color: colors.textSecondary, fontSize: 14 },
    status: { marginBottom: space.lg },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm, marginBottom: space.lg },
    action: { flexGrow: 1, minHeight: 44 },
    sendSplits: { marginTop: space.sm },
    picker: {
      marginVertical: space.sm,
      padding: space.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.background,
    },
    pickerTitle: { color: colors.textSecondary, fontSize: 14, fontWeight: "600" },
    pickerBack: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: space.xs },
    choice: {
      minHeight: 44,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    box: {
      width: 24,
      height: 24,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.textMuted,
      borderRadius: radius.sm,
    },
    headline: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: space.sm },
    bigNumber: { color: colors.textPrimary, fontSize: 40 },
    unit: { color: colors.textMuted, fontSize: 16 },
    groups: { gap: space.lg },
    remove: { minHeight: 44, justifyContent: "center", marginTop: space.xl },
    removeText: { color: colors.error, fontSize: 16, fontWeight: "600" },
  });
