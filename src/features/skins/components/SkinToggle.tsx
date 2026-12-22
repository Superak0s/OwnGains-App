import React from "react"
import { StyleSheet, Switch, View } from "react-native"
import { Text } from "@shared/components/Text"
import { useUi } from "@shared/components/ui"

export default function SkinToggle({
  label,
  value,
  disabled,
  last,
  onChange,
}: {
  readonly label: string
  readonly value: boolean
  readonly disabled?: boolean
  readonly last?: boolean
  readonly onChange: (v: boolean) => void
}): React.ReactElement {
  const { ui, colors } = useUi()
  return (
    <View style={[styles.row, !last && ui.rowRule]}>
      <Text style={[styles.label, { color: disabled ? colors.textMuted : colors.textPrimary }]}>{label}</Text>
      <Switch value={value} disabled={disabled} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: "row", alignItems: "center" },
  label: { flex: 1, fontSize: 16 },
})
