import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import { Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import ModalSheet from "@shared/components/ModalSheet";
import { Button, space } from "@shared/components/ui";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { getAppModeSync } from "@shared/services/appMode";
import { getAppRole } from "@shared/services/appRole";
import { CHAPTERS, TRAINER_TOUR, TUTORIAL, type ChapterId } from "./chapters";
import { useTutorial } from "./TutorialContext";
import { onTutorialStateChange, readTutorialState } from "./tutorialState";

export default function TutorialMenuSheet({
  visible,
  onClose,
}: {
  readonly visible: boolean;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { start } = useTutorial();
  const [state, setState] = useState(readTutorialState);
  useEffect(() => onTutorialStateChange.subscribe(setState), []);
  useEffect(() => {
    if (visible) setState(readTutorialState());
  }, [visible]);

  const offline = getAppModeSync() === "offline";
  const ids = !offline && getAppRole() === "trainer" ? [...TUTORIAL, ...TRAINER_TOUR] : TUTORIAL;
  const done = ids.filter((id) => state.completed.includes(id)).length;
  const play = (queue: ChapterId[]) => {
    onClose();
    start(queue);
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Tutorial"
      subtitle={`${done}/${ids.length} chapters done`}
      showCancelButton={false}
      showConfirmButton={false}
      scrollable
    >
      <Button label="Play all" onPress={() => play(ids)} full accessibilityLabel="Play the whole tutorial" style={styles.playAll} />
      {ids.map((id, i) => {
        const ch = CHAPTERS[id];
        const isDone = state.completed.includes(id);
        return (
          <TouchableOpacity
            key={id}
            style={[styles.row, i < ids.length - 1 && styles.rule]}
            onPress={() => play([id])}
            accessibilityRole="button"
            accessibilityLabel={`Play ${ch.title}${isDone ? ", completed" : ""}${ch.onlineOnly && offline ? ", needs online mode" : ""}`}
          >
            <Text style={styles.title}>{ch.title}</Text>
            {ch.onlineOnly && offline && <Text style={styles.tag}>Needs online mode</Text>}
            {isDone && <Text style={styles.done}>Done</Text>}
            <Icon name="chevronRight" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        );
      })}
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    playAll: { marginBottom: space.sm },
    row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, paddingVertical: space.sm },
    rule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
    title: { flex: 1, fontSize: 16, color: colors.textPrimary },
    tag: { fontSize: 14, color: colors.textMuted },
    done: { fontSize: 14, fontWeight: "600", color: colors.success },
  });
