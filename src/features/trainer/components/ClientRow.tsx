import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { useUi } from "@shared/components/ui";
import type { ClientSummary } from "../types";
import { clientStatus, weeklyTarget } from "../utils/roster";
import { daysSinceLocal } from "@utils/format";

export const daysAgoText = (iso: string, now: Date): string => {
  const days = daysSinceLocal(new Date(iso), now);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
};

const lastWorkoutText = (lastWorkoutAt: string | null, now: Date): string =>
  lastWorkoutAt ? `Last workout ${daysAgoText(lastWorkoutAt, now)}` : "No workouts yet";

export const clientStatusLine = (client: ClientSummary, now: Date): string => {
  const target = weeklyTarget(client.activeProgramDayCount);
  const week = target === null ? "" : `, ${client.sessionsThisWeek} of ${target} this week`;
  return lastWorkoutText(client.lastWorkoutAt, now) + week;
};

interface ClientRowProps {
  readonly client: ClientSummary;
  readonly now: Date;
  readonly last: boolean;
  readonly onPress: (client: ClientSummary) => void;
}

export default function ClientRow({ client, now, last, onPress }: ClientRowProps): React.JSX.Element {
  const { ui, colors } = useUi();
  const status = clientStatus(client, now);
  const target = weeklyTarget(client.activeProgramDayCount);
  const behind = status === "behind" ? ". Behind" : "";
  return (
    <TouchableOpacity
      style={[ui.row, !last && ui.rowRule]}
      onPress={() => onPress(client)}
      accessibilityRole="button"
      accessibilityLabel={`${client.username}. ${clientStatusLine(client, now)}${behind}. Open client`}
    >
      <View style={ui.rowMain}>
        <Text style={ui.rowTitle}>{client.username}</Text>
        <Text style={[ui.rowMeta, status === "inactive" && { color: colors.warning }]}>
          {lastWorkoutText(client.lastWorkoutAt, now)}
        </Text>
        {behind !== "" && <Text style={[ui.rowMeta, { color: colors.warning }]}>Behind</Text>}
      </View>
      <View style={styles.week}>
        <View style={styles.count}>
          <Figure style={[styles.sessions, { color: colors.textPrimary }]}>{client.sessionsThisWeek}</Figure>
          {target !== null && <Text style={ui.rowMeta}>{`of ${target}`}</Text>}
        </View>
        <Text style={ui.metricMeta}>this week</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  week: { alignItems: "flex-end" },
  count: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  sessions: { fontSize: 20 },
});
