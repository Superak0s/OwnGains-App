import React from "react";
import { ScrollView, StyleSheet, TouchableOpacity } from "react-native";
import { Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type { Friend, PermissionType } from "../services";
import type { ReceivedProgram } from "../types";
import { friendTabLocks } from "../utils";

interface FriendTabDescriptor {
  key: string;
  label: string;
  locked: boolean;
}

interface FriendTabsBarProps {
  readonly selectedFriend: Friend | null;
  readonly activeFriendTab: string;
  readonly receivedPrograms: ReceivedProgram[];
  readonly hasReceivedPermission: (
    friendId: number | string | undefined,
    type: PermissionType,
  ) => boolean;
  readonly onSelectTab: (tabKey: string) => void;
  readonly onLockedTab: (tabKey: string) => void;
  /** Adds the Schedule tab, shown on the client's view of their trainer. */
  readonly showSchedule?: boolean;
}

export function FriendTabsBar({
  selectedFriend,
  activeFriendTab,
  receivedPrograms,
  hasReceivedPermission,
  onSelectTab,
  onLockedTab,
  showSchedule,
}: FriendTabsBarProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const locks = friendTabLocks(
    selectedFriend?.id,
    receivedPrograms,
    hasReceivedPermission,
  );

  const tabs: FriendTabDescriptor[] = [
    { key: "history", label: "History", locked: locks.history },
    { key: "analytics", label: "Analytics", locked: locks.analytics },
    { key: "program", label: "Program", locked: locks.program },
    { key: "live", label: "Live", locked: locks.live },
    ...(showSchedule ? [{ key: "schedule", label: "Schedule", locked: false }] : []),
    { key: "actions", label: "Actions", locked: locks.actions },
  ];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole='tablist'
      style={styles.bar}
      contentContainerStyle={styles.content}
    >
      {tabs.map((tab) => {
        const isActive = activeFriendTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            accessibilityRole='tab'
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={tab.locked ? `${tab.label}, locked` : tab.label}
            style={[
              styles.tab,
              isActive && styles.tabActive,
              tab.locked && styles.tabLocked,
            ]}
            onPress={() =>
              tab.locked ? onLockedTab(tab.key) : onSelectTab(tab.key)
            }
          >
            <Text
              style={[
                styles.label,
                isActive && styles.labelActive,
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
            {tab.locked ? (
              <Icon name='lock' size={14} color={colors.textMuted} />
            ) : null}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    bar: { flexGrow: 0, marginBottom: 16 },
    content: { paddingHorizontal: 16 },
    tab: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      minHeight: 44,
      marginRight: 24,
      borderBottomWidth: 2,
      borderBottomColor: "transparent",
    },
    tabActive: { borderBottomColor: colors.accent },
    tabLocked: { opacity: 0.5 },
    label: { fontSize: 16, fontWeight: "600", color: colors.textMuted },
    labelActive: { color: colors.textPrimary },
  });
