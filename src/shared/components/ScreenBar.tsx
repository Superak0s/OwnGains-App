import React, { useEffect, useReducer, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useMessages } from "@features/messages/MessagesContext";
import { tutorialAnchor } from "@features/tutorial/anchors";
import { useTheme } from "@shared/context/ThemeContext";
import { useWorkoutPick } from "@shared/context/WorkoutContext";
import { SCREEN_BAR_HEIGHT } from "@shared/layout";
import { tabMeta, type MainTabName } from "@shared/services/tabOrder";
import { dayLabel } from "@utils/dayCarryOver";
import { displayDayNumber } from "@utils/programDays";
import { calculateRestTime, calculateSessionTime } from "@utils/session";
import { Icon } from "./Icon";
import { Figure, Text } from "./Text";

const MAX_FONT_SCALE = 1.3;

const two = (n: number): string => String(n).padStart(2, "0");

const clock = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(seconds % 60)}`;
};

interface WorkoutClockProps {
  readonly startedAt: string;
  readonly lastSetAt: string | null;
  readonly color: string;
}

function WorkoutClock({ startedAt, lastSetAt, color }: WorkoutClockProps): React.JSX.Element {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <Figure style={[styles.clock, { color }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {clock(calculateSessionTime(startedAt))}
      </Figure>
      {!!lastSetAt && (
        <Figure style={[styles.rest, { color }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {`Rest ${clock(calculateRestTime(lastSetAt))}`}
        </Figure>
      )}
    </>
  );
}

/** The bottom bar: the current screen's name opens the list of screens, the other side always opens the workout. */
export function ScreenBar({ state, navigation, insets }: BottomTabBarProps): React.JSX.Element {
  const { colors } = useTheme();
  const { unreadCount } = useMessages();
  const { workoutStartTime, untimedSession, lastSetEndTime, workoutData, selectedSplit, currentDay } =
    useWorkoutPick(
      "workoutStartTime",
      "untimedSession",
      "lastSetEndTime",
      "workoutData",
      "selectedSplit",
      "currentDay",
    );
  const [listOpen, setListOpen] = useState(false);

  // From the routes and not the role, which changes one render before them.
  const trainer = state.routes.some((route) => route.name === "Clients");
  const messagesRoute = trainer ? "Clients" : "Friends";
  const hasMessages = unreadCount > 0 && state.routes.some((route) => route.name === messagesRoute);
  const unread = unreadCount > 99 ? "99+" : String(unreadCount);

  const current = state.routes[state.index];
  const currentLabel = tabMeta(current.name as MainTabName, trainer).label;
  // In Trainer Mode the app-wide workout is the trainer's own, not the client's.
  const startedAt = trainer ? null : workoutStartTime;

  let idleLabel = tabMeta("Workout", trainer).label;
  if (!trainer && workoutData && selectedSplit) {
    idleLabel = dayLabel(displayDayNumber(workoutData.days ?? [], selectedSplit, currentDay));
  }

  const openScreen = (name: string): void => {
    setListOpen(false);
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (route.key !== current.key && !event.defaultPrevented) navigation.navigate(route.name);
  };

  const inset = { paddingBottom: insets.bottom };

  const bar = (
    <View
      style={[
        styles.bar,
        {
          height: SCREEN_BAR_HEIGHT + insets.bottom,
          backgroundColor: colors.background,
          borderTopColor: colors.separator,
        },
      ]}
    >
      <Pressable
        ref={tutorialAnchor("tabbar.toggle")}
        style={[styles.name, inset]}
        onPress={() => setListOpen(!listOpen)}
        accessibilityRole="button"
        accessibilityLabel={`${currentLabel}, change screen${hasMessages ? `, ${unread} unread` : ""}`}
        accessibilityState={{ expanded: listOpen }}
      >
        <Text
          style={[styles.nameText, { color: colors.textPrimary }]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {currentLabel}
        </Text>
        <Icon name={listOpen ? "chevronDown" : "chevronUp"} color={colors.textMuted} />
        {hasMessages && (
          <Text style={[styles.unread, { color: colors.error }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {startedAt ? unread : `${unread} unread`}
          </Text>
        )}
      </Pressable>
      <Pressable
        style={[styles.workout, inset, !!startedAt && { backgroundColor: colors.accent }]}
        onPress={() => openScreen("Workout")}
        accessibilityRole="button"
        accessibilityLabel={`${startedAt ? "Workout in progress" : idleLabel}, open workout`}
      >
        {startedAt && !untimedSession ? (
          <WorkoutClock startedAt={startedAt} lastSetAt={lastSetEndTime} color={colors.textOnAccent} />
        ) : (
          <>
            {!startedAt && <Icon name="dumbbell" color={colors.accent} />}
            <Text
              style={[styles.workoutText, { color: startedAt ? colors.textOnAccent : colors.accent }]}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            >
              {startedAt ? "In progress" : idleLabel}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );

  return (
    <>
      {bar}
      <Modal
        visible={listOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setListOpen(false)}
        statusBarTranslucent
        hardwareAccelerated
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
          onPress={() => setListOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close the list of screens"
        />
        <Animated.View
          entering={SlideInDown.duration(220)}
          style={[styles.list, { backgroundColor: colors.background }]}
          accessibilityRole="tablist"
        >
          {state.routes.map((route) => {
            const { icon, label } = tabMeta(route.name as MainTabName, trainer);
            const selected = route.key === current.key;
            const count = hasMessages && route.name === messagesRoute;
            return (
              <Pressable
                key={route.key}
                style={styles.row}
                onPress={() => openScreen(route.name)}
                accessibilityRole="tab"
                accessibilityLabel={count ? `${label}, ${unread} unread` : label}
                accessibilityState={{ selected }}
              >
                <Icon name={icon} color={selected ? colors.accent : colors.textMuted} />
                <Text
                  style={[styles.rowText, { color: selected ? colors.accent : colors.textPrimary }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                >
                  {label}
                </Text>
                {count && (
                  <Text style={[styles.unread, { color: colors.error }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {unread}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </Animated.View>
        {bar}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth },
  name: { flex: 1, minWidth: 96, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 },
  nameText: { flexShrink: 1, fontSize: 20, fontWeight: "700" },
  unread: { fontSize: 14 },
  workout: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18 },
  workoutText: { fontSize: 16, fontWeight: "600" },
  clock: { fontSize: 22 },
  rest: { flexShrink: 1, fontSize: 16, fontWeight: "600" },
  backdrop: { flex: 1 },
  list: { flexDirection: "row", flexWrap: "wrap", paddingVertical: 10 },
  row: { width: "50%", height: 56, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16 },
  rowText: { flexShrink: 1, fontSize: 17, fontWeight: "600" },
});
