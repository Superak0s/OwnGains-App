import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { radius, space } from "@shared/components/ui";
import ModalSheet from "@shared/components/ModalSheet";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";

export interface PickerClient {
  readonly userId: string;
  readonly username: string;
  /** Why the client can't be picked yet. */
  readonly unavailable?: string;
}

interface ClientPickerSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly clients: readonly PickerClient[];
  readonly selectedId: string | null;
  /** Called with null when the trainer picks their own entry. */
  readonly onChoose: (userId: string | null) => void;
  /** The trainer's own entry above the clients, left out when unset. */
  readonly ownLabel?: string;
  readonly emptyText: string;
}

/** A searchable client list in a sheet, shared by the trainer's tabs that switch between clients. */
export default function ClientPickerSheet({
  visible,
  onClose,
  title,
  clients,
  selectedId,
  onChoose,
  ownLabel,
  emptyText,
}: ClientPickerSheetProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (visible) setQuery("");
  }, [visible]);

  const needle = query.trim().toLowerCase();
  const matches = clients.filter((c) => c.username.toLowerCase().includes(needle));

  return (
    <ModalSheet visible={visible} onClose={onClose} title={title}>
      {ownLabel && <Option label={ownLabel} selected={selectedId === null} onPress={() => onChoose(null)} styles={styles} />}
      {clients.length > 5 && (
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search by username"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Search clients by username"
          autoCapitalize="none"
          autoCorrect={false}
        />
      )}
      {matches.map((c) => (
        <Option
          key={c.userId}
          label={c.username}
          detail={c.unavailable}
          selected={selectedId === c.userId}
          onPress={c.unavailable ? undefined : () => onChoose(c.userId)}
          styles={styles}
        />
      ))}
      {clients.length > 0 && matches.length === 0 && (
        <Text style={styles.detail}>{`No client named "${query.trim()}"`}</Text>
      )}
      {clients.length === 0 && <Text style={styles.detail}>{emptyText}</Text>}
    </ModalSheet>
  );
}

interface OptionProps {
  readonly label: string;
  readonly detail?: string;
  readonly selected: boolean;
  readonly onPress?: () => void;
  readonly styles: ReturnType<typeof makeStyles>;
}

function Option({ label, detail, selected, onPress, styles }: OptionProps): React.JSX.Element {
  return (
    <TouchableOpacity
      style={styles.option}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !onPress }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.optionText, !onPress && styles.muted]}>{label}</Text>
        {detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
      {selected && <Icon name="check" color={styles.check.color} />}
    </TouchableOpacity>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    search: {
      minHeight: 48,
      backgroundColor: colors.inputBackground,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      paddingHorizontal: space.md,
      fontSize: 16,
      color: colors.textPrimary,
      marginBottom: space.sm,
    },
    check: { color: colors.accent },
    option: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 52,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    optionText: { color: colors.textPrimary, fontSize: 16 },
    muted: { color: colors.textSecondary },
    detail: { color: colors.textSecondary, fontSize: 14 },
  });
