import { useMemo } from "react";
import {
  StyleSheet,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { useTheme, type ThemeColors } from "../context/ThemeContext";

interface ScreenTitleProps {
  readonly title: string;
  readonly subtitle?: string | null;
  readonly style?: StyleProp<ViewStyle>;
  /** Turns the title into a dropdown trigger with a chevron. */
  readonly onPress?: () => void;
  readonly accessibilityHint?: string;
}

export default function ScreenTitle({
  title,
  subtitle,
  style,
  onPress,
  accessibilityHint,
}: ScreenTitleProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const heading = (
    <Text style={styles.title} accessibilityRole='header' numberOfLines={1}>
        {title}
      </Text>
  );
  return (
    <View style={[styles.container, style]}>
      {onPress ? (
        <TouchableOpacity
          onPress={onPress}
          style={styles.trigger}
          accessibilityRole='button'
          accessibilityLabel={title}
          accessibilityHint={accessibilityHint}
        >
          {heading}
          <Icon name="chevronDown" color={colors.accent} />
        </TouchableOpacity>
      ) : (
        heading
      )}
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { marginBottom: 16 },
    title: {
      fontSize: 28,
      fontWeight: "700",
      flexShrink: 1,
      color: colors.textPrimary,
    },
    trigger: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
    subtitle: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
  });
