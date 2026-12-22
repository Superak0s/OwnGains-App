import { StyleSheet, View } from "react-native";
import { Text } from "@shared/components/Text";
import { Icon, type IconName } from "@shared/components/Icon";
import { useTheme } from "@shared/context/ThemeContext";
import { useMessages } from "@features/messages/MessagesContext";

interface TabIconProps {
  readonly icon: IconName;
  readonly label: string;
  readonly focused: boolean;
  readonly badge?: number;
}

const TabIcon = ({ icon, label, focused, badge = 0 }: TabIconProps) => {
  const { colors } = useTheme();
  return (
    <View style={styles.tabIconContainer}>
      {/* Android draws a background colour changed after mount without its radius, so remount it. */}
      <View
        key={String(focused)}
        style={[
          styles.iconWrapper,
          { backgroundColor: focused ? colors.accentLight : "transparent" },
        ]}
      >
        <Icon name={icon} size={24} color={focused ? colors.accent : colors.textMuted} />
        {badge > 0 && (
          <View style={[styles.badge, { backgroundColor: colors.error }]}>
            <Text style={[styles.badgeText, { color: colors.textOnAccent }]}>{badge > 99 ? "99+" : badge}</Text>
          </View>
        )}
      </View>
      <Text
        style={[
          styles.label,
          { color: colors.textMuted },
          focused && { color: colors.accent, fontWeight: "700" },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const UnreadTabIcon = (props: TabIconProps) => (
  <TabIcon {...props} badge={useMessages().unreadCount} />
);

/**
 * Builds a `tabBarIcon` render function.
 *
 * @remarks Tab bars call the result as a plain function, not as a component,
 * so hooks belong in the element it returns, never in the function itself.
 */
export const createTabBarIcon = (icon: IconName, label: string, withUnreadBadge = false) => {
  const TabComponent = withUnreadBadge ? UnreadTabIcon : TabIcon;
  const TabBarIcon = ({ focused }: { readonly focused: boolean }) => (
    <TabComponent icon={icon} label={label} focused={focused} />
  );
  TabBarIcon.displayName = `TabBarIcon(${label})`;
  return TabBarIcon;
};

const styles = StyleSheet.create({
  tabIconContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 5,
    minWidth: 65,
  },
  iconWrapper: {
    width: 52,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 12, fontWeight: "700" },
  label: {
    fontSize: 12,
    fontWeight: "600",
  },
});
