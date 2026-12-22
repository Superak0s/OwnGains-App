import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@shared/context/ThemeContext";
import { radius } from "@shared/components/ui";
import type { AnchorRect } from "./anchors";
import type { Gesture } from "./chapters";

function useLoop(duration: number) {
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    t.value = withRepeat(withSequence(withTiming(1, { duration }), withTiming(0, { duration: 0 })), -1);
    return () => cancelAnimation(t);
  }, [reduceMotion, t, duration]);
  return { t, reduceMotion };
}

const DOT = 28;
const DOT_GAP = 8;

/** One dot per finger, moving the way the gesture does. */
export function Hand({ gesture, x, y }: { readonly gesture: Gesture; readonly x: number; readonly y: number }) {
  const { colors } = useTheme();
  const { t } = useLoop(1000);
  const style = useAnimatedStyle(() => {
    if (gesture === "tap") return { transform: [{ scale: 1 - 0.25 * Math.sin(t.value * Math.PI) }] };
    if (gesture === "swipe") return { transform: [{ translateX: -70 * t.value }] };
    return { transform: [{ translateY: 90 * t.value }] };
  });
  const fingers = gesture === "twoFinger" ? 2 : 1;
  const width = fingers * DOT + (fingers - 1) * DOT_GAP;
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.hand, { left: x - width / 2, top: y }, style]}
    >
      {Array.from({ length: fingers }, (_, i) => (
        <View key={i} style={[styles.dot, { backgroundColor: colors.accent }]} />
      ))}
    </Animated.View>
  );
}

export function PulseRing({ rect }: { readonly rect: AnchorRect }) {
  const { colors } = useTheme();
  const { t, reduceMotion } = useLoop(1400);
  const style = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 1 : 1 - t.value,
    transform: [{ scale: reduceMotion ? 1 : 1 + 0.15 * t.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.ring, { left: rect.x, top: rect.y, width: rect.width, height: rect.height, borderColor: colors.accent }, style]}
    />
  );
}

const styles = StyleSheet.create({
  hand: { position: "absolute", flexDirection: "row", gap: DOT_GAP },
  dot: { width: DOT, height: DOT, borderRadius: radius.pill, opacity: 0.8 },
  ring: { position: "absolute", borderWidth: 3, borderRadius: radius.lg },
});
