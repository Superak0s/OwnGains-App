import React from "react";
import { View, StyleSheet } from "react-native";
import { Text } from "@shared/components/Text";
import { Button, IconButton } from "@shared/components/ui";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";

interface InviteBannerProps {
  readonly invite: { fromUsername: string } | null;
  readonly onAccept: () => void;
  readonly onDecline: () => void;
}

export function InviteBanner({
  invite,
  onAccept,
  onDecline,
}: InviteBannerProps): React.JSX.Element | null {
  const { colors } = useTheme();
  const bannerStyles = makeBannerStyles(colors);
  if (!invite) return null;
  return (
    <View style={bannerStyles.container}>
      <View style={bannerStyles.left}>
        <Text style={bannerStyles.title}>Joint session invite</Text>
        <Text style={bannerStyles.sub}>
          <Text style={bannerStyles.username}>{invite.fromUsername}</Text>
          {" wants to lift together!"}
        </Text>
      </View>
      <View style={bannerStyles.actions}>
        <Button size='sm' label='Join' onPress={onAccept} />
        <IconButton icon='close' label='Decline invite' onPress={onDecline} />
      </View>
    </View>
  );
}

const makeBannerStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.background,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    left: { flex: 1 },
    title: {
      color: colors.textPrimary,
      fontWeight: "600",
      fontSize: 16,
      marginBottom: 2,
    },
    sub: { color: colors.textSecondary, fontSize: 14 },
    username: { color: colors.textPrimary, fontWeight: "600" },
    actions: { flexDirection: "row", gap: 8, alignItems: "center" },
  });
