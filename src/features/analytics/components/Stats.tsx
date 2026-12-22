import { StyleSheet, View } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { space } from "@shared/components/ui";
import { useTheme } from "@shared/context/ThemeContext";

/** Text such as "80kg" or "12 sets", with the number as a Figure and the unit beside it. */
export function Value({
  text,
  size = 16,
}: {
  readonly text: string;
  readonly size?: number;
}) {
  const { colors } = useTheme();
  const [, number, unit] = /^([+-]?[\d.]+)(\D*)$/.exec(text) ?? [
    text,
    text,
    "",
  ];
  return (
    <View style={styles.value}>
      <Figure style={{ fontSize: size, color: colors.textPrimary }}>
        {number}
      </Figure>
      {unit ? (
        <Text style={[styles.unit, { color: colors.textMuted }]}>
          {unit.trim()}
        </Text>
      ) : null}
    </View>
  );
}

export function StatTable({
  rows,
}: {
  readonly rows: readonly (readonly [label: string, value: string])[];
}) {
  const { colors } = useTheme();
  return (
    <View>
      {rows.map(([label, value], i) => (
        <View
          key={label}
          accessible
          style={[
            styles.row,
            i < rows.length - 1 && {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: colors.separator,
            },
          ]}
        >
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            {label}
          </Text>
          <Value text={value} size={20} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  value: { flexDirection: "row", alignItems: "baseline", gap: 3 },
  unit: { fontSize: 14 },
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.md,
    paddingVertical: space.sm,
  },
  label: { fontSize: 14, flexShrink: 1 },
});
