import React, { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  View,
  TouchableOpacity,
  Animated,
} from "react-native";
import { Text } from "@shared/components/Text";
import { useTheme } from "@shared/context/ThemeContext";
import type { PartnerProgress } from "@shared/context/hooks/useJointSession";
import { getPartnerStatusText } from "../utils";
import { makeTrainerBannerStyles } from "./TrainerBanner";
import { Avatar } from "@shared/components/Avatar";

interface PartnerBannerProps {
  partnerProgress: PartnerProgress | null;
  isPartnerReady: boolean;
  syncPulse: boolean;
  partnerUsername: string;
  partnerUserId?: string | number;
  onLeave: () => void;
}

export function PartnerBanner({
  partnerProgress,
  isPartnerReady,
  syncPulse,
  partnerUsername,
  partnerUserId,
  onLeave,
}: Readonly<PartnerBannerProps>): React.JSX.Element {
  const { colors } = useTheme();
  const bannerStyles = makeTrainerBannerStyles(colors);
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!syncPulse) return;
    let cancelled = false;
    const step = (toValue: number) =>
      Animated.timing(pulse, { toValue, duration: 120, useNativeDriver: true });
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (cancelled || reduceMotion) return;
        Animated.loop(Animated.sequence([step(1.04), step(1)]), {
          iterations: 2,
        }).start();
      });
    return () => {
      cancelled = true;
    };
  }, [syncPulse, pulse]);

  const statusText = getPartnerStatusText(isPartnerReady, partnerProgress);

  return (
    <Animated.View
      style={[bannerStyles.container, { transform: [{ scale: pulse }] }]}
    >
      <View style={bannerStyles.liveDot} />
      <Avatar
        name={partnerUsername}
        size={26}
        userId={partnerUserId}
        style={bannerStyles.avatarRing}
        textStyle={bannerStyles.avatarText}
      />
      <Text style={bannerStyles.label} numberOfLines={1}>
        <Text style={bannerStyles.name}>{partnerUsername}</Text>
        {"  "}
        <Text style={bannerStyles.status}>{statusText}</Text>
      </Text>
      <TouchableOpacity
        style={bannerStyles.stopButton}
        accessibilityRole='button'
        accessibilityLabel='Leave joint session'
        onPress={onLeave}
      >
        <Text style={bannerStyles.name}>Leave</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}
