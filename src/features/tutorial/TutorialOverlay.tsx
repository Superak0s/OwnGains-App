import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { Button, radius, space, type } from "@shared/components/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Mask, Rect } from "react-native-svg";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { measureAnchor, waitForAnchor, type AnchorRect } from "./anchors";
import type { Chapter, Step } from "./chapters";
import { Hand, PulseRing } from "./motion";
import Practice from "./practice/Practice";

const DIM = "rgba(0,0,0,0.72)";
const PAD = 6;
const GIVE_UP_MS = 1500;

interface Props {
  readonly step: Step;
  readonly chapter: Chapter;
  readonly stepLabel: string;
  readonly canGoBack: boolean;
  readonly isLast: boolean;
  readonly onHole: (r: AnchorRect | null) => void;
  readonly onNext: () => void;
  readonly onBack: () => void;
  readonly onSkipChapter: () => void;
  readonly onExit: () => void;
}

const block = { onStartShouldSetResponder: () => true } as const;

const padded = (rect: AnchorRect | null | "pending") =>
  rect && rect !== "pending"
    ? { x: rect.x - PAD, y: rect.y - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
    : null;

const nextStepLabel = (practicePending: boolean, isLast: boolean): string => {
  if (practicePending) return "Skip practice";
  return isLast ? "Done" : "Next";
};

export default function TutorialOverlay(p: Props): React.JSX.Element {
  const { step } = p;
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [rect, setRect] = useState<AnchorRect | null | "pending">(step.kind === "spotlight" ? "pending" : null);
  const [practiceDone, setPracticeDone] = useState(false);

  useEffect(() => {
    if (step.kind !== "spotlight") return;
    let alive = true;
    // measureInWindow may never call back, and the race keeps the step from hanging on "pending".
    const giveUp = new Promise<null>((resolve) => setTimeout(() => resolve(null), GIVE_UP_MS));
    void Promise.race([waitForAnchor(step.anchor), giveUp]).then((r) => alive && setRect(r));
    // Re-measured so the hole follows the tab bar sliding back in or a list scrolling.
    const id = setInterval(() => {
      void measureAnchor(step.anchor).then((r) => alive && r && setRect(r));
    }, 500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [step]);

  const hole = step.kind === "spotlight" ? padded(rect) : null;
  const { onHole } = p;
  const tapHole = step.kind === "spotlight" && step.advanceOn === "tap" ? hole : null;
  useEffect(() => {
    onHole(tapHole);
  }, [onHole, tapHole?.x, tapHole?.y, tapHole?.width, tapHole?.height]);

  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      <View style={styles.heading}>
        <Text style={styles.chapterTitle} numberOfLines={1}>{p.chapter.title}</Text>
        <Figure style={styles.stepLabel}>{p.stepLabel}</Figure>
      </View>
      <TouchableOpacity onPress={p.onSkipChapter} accessibilityRole="button" accessibilityLabel="Skip this chapter" style={styles.topBtn}>
        <Text style={styles.topBtnText}>Skip chapter</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={p.onExit} accessibilityRole="button" accessibilityLabel="Exit tutorial" style={styles.topBtn}>
        <Icon name="close" color="#ffffff" />
      </TouchableOpacity>
    </View>
  );

  const practicePending = step.kind === "practice" && !practiceDone;
  const nextLabel = nextStepLabel(practicePending, p.isLast);
  const bottomBar = (
    <View style={styles.bottomBar}>
      <Button label="Back" variant="quiet" onPress={p.onBack} disabled={!p.canGoBack} accessibilityLabel="Previous step" />
      <Button label={nextLabel} variant={practicePending ? "quiet" : "primary"} onPress={p.onNext} />
    </View>
  );

  if (step.kind === "spotlight" && rect === "pending") {
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: DIM }]} accessibilityViewIsModal {...block} />;
  }

  if (step.kind === "spotlight" && hole) {
    const below = hole.y + hole.height / 2 < height / 2;
    const bands = {
      above: { left: 0, top: 0, width, height: Math.max(0, hole.y) },
      below: { left: 0, top: hole.y + hole.height, width, height: Math.max(0, height - hole.y - hole.height) },
      left: { left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.height },
      right: { left: hole.x + hole.width, top: hole.y, width: Math.max(0, width - hole.x - hole.width), height: hole.height },
    };
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none" accessibilityViewIsModal>
        <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <Mask id="tutorialHole">
              <Rect x={0} y={0} width={width} height={height} fill="white" />
              <Rect x={hole.x} y={hole.y} width={hole.width} height={hole.height} rx={radius.lg} fill="black" />
            </Mask>
          </Defs>
          <Rect x={0} y={0} width={width} height={height} fill={DIM} mask="url(#tutorialHole)" />
        </Svg>
        {Object.entries(bands).map(([side, b]) => (
          <View key={side} style={[styles.abs, b]} {...block} />
        ))}
        {step.advanceOn === "next" && <View style={[styles.abs, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]} {...block} />}
        <PulseRing rect={hole} />
        {step.gesture && <Hand gesture={step.gesture} x={hole.x + hole.width / 2} y={hole.y + hole.height / 2} />}
        {topBar}
        <View style={[styles.bubble, below ? { top: hole.y + hole.height + 16 } : { bottom: height - hole.y + 16 }]}>
          <Text style={styles.bubbleText} accessibilityLiveRegion="polite">{step.caption}</Text>
          {bottomBar}
        </View>
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: DIM }]} accessibilityViewIsModal {...block}>
      {topBar}
      <View pointerEvents="box-none" style={[styles.panelWrap, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.panel}>
          <ScrollView
            style={styles.panelScroll}
            contentContainerStyle={styles.panelContent}
            scrollEnabled={!(step.kind === "practice" && step.practice.type === "twoFingerPull")}
          >
            <StepBody step={step} styles={styles} practiceDone={practiceDone} onPracticeDone={() => setPracticeDone(true)} />
          </ScrollView>
          {bottomBar}
        </View>
      </View>
    </View>
  );
}

function StepBody({ step, styles, practiceDone, onPracticeDone }: {
  readonly step: Step;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly practiceDone: boolean;
  readonly onPracticeDone: () => void;
}): React.JSX.Element {
  if (step.kind === "card") {
    return (
      <>
        <Text style={styles.cardTitle} accessibilityRole="header">{step.title}</Text>
        <Text style={styles.cardBody}>{step.body}</Text>
      </>
    );
  }
  if (step.kind === "practice") {
    return (
      <>
        <Text style={styles.cardBody}>{step.caption}</Text>
        <Practice spec={step.practice} onComplete={onPracticeDone} />
        {practiceDone && <Text style={styles.done}>Nice. That's how it works.</Text>}
      </>
    );
  }
  return (
    <>
      <Text style={styles.cardTitle} accessibilityRole="header">{step.caption}</Text>
      <Text style={styles.cardBody}>{step.fallback}</Text>
    </>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    abs: { position: "absolute" },
    topBar: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: space.lg, gap: space.sm },
    heading: { flex: 1 },
    chapterTitle: { color: "#ffffff", fontWeight: "700", fontSize: 16 },
    stepLabel: { color: "#ffffff", fontSize: 14 },
    topBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
    topBtnText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
    bubble: { position: "absolute", left: space.lg, right: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.lg },
    bubbleText: { color: colors.textPrimary, fontSize: 16, lineHeight: 24 },
    bottomBar: { flexDirection: "row", justifyContent: "space-between", gap: space.sm },
    panelWrap: { flex: 1, justifyContent: "center", paddingHorizontal: space.lg },
    panel: { flexShrink: 1, backgroundColor: colors.background, borderRadius: radius.lg, padding: space.lg, gap: space.lg },
    panelScroll: { flexGrow: 0 },
    panelContent: { gap: space.md },
    cardTitle: { ...type.heading, color: colors.textPrimary },
    cardBody: { fontSize: 16, lineHeight: 24, color: colors.textSecondary },
    done: { fontSize: 16, fontWeight: "600", color: colors.success },
  });
