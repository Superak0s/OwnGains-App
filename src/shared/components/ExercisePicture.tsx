import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@shared/context/ThemeContext";
import ModalSheet from "./ModalSheet";
import { Text } from "./Text";
import { radius, space } from "./ui";
import { useExercisePictures, type ExercisePictureSource } from "@shared/services/exercisePictures";

interface FullPictureProps {
  readonly source: ExercisePictureSource;
  readonly label: string;
  readonly width: number;
  readonly onError: () => void;
}

function FullPicture({ source, label, width, onError }: FullPictureProps) {
  const [ratio, setRatio] = useState(4 / 3);
  return (
    <Image
      source={source}
      accessibilityLabel={label}
      style={[styles.full, { width, aspectRatio: ratio }]}
      onLoad={({ source: loaded }) => setRatio(loaded.width / loaded.height)}
      onError={onError}
    />
  );
}

interface GalleryProps {
  readonly pictures: ExercisePictureSource[];
  readonly onError: (uri: string) => void;
}

function Gallery({ pictures, onError }: GalleryProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  return (
    <ScrollView
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.pages}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {pictures.map((picture, index) => (
        <View key={picture.uri}>
          <FullPicture
            source={picture}
            label={`Picture ${index + 1} of ${pictures.length}`}
            width={width}
            onError={() => onError(picture.uri)}
          />
          {pictures.length > 1 && (
            <Text style={[styles.count, { color: colors.textMuted }]}>
              {`${index + 1} of ${pictures.length}`}
            </Text>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

interface Props {
  readonly name: string;
}

/**
 * The first of the user's own pictures of an exercise. A tap opens all of them, to swipe
 * through. Renders nothing when there is none.
 */
export function ExercisePicture({ name }: Props) {
  const [failed, setFailed] = useState<string[]>([]);
  const pictures = useExercisePictures(name).filter(({ uri }) => !failed.includes(uri));
  // Undefined until the first tap, so a long list does not mount a sheet per row.
  const [open, setOpen] = useState<boolean>();

  const first = pictures[0];
  if (!first) return null;
  const onError = (uri: string) => setFailed((uris) => [...uris, uri]);

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Show pictures of ${name}`}
        onPress={() => setOpen(true)}
      >
        <Image
          source={first}
          recyclingKey={first.uri}
          style={styles.thumb}
          onError={() => onError(first.uri)}
        />
      </TouchableOpacity>
      {open !== undefined && (
        <ModalSheet
          visible={open}
          onClose={() => setOpen(false)}
          title={name}
          showConfirmButton={false}
          cancelText="Close"
          scrollable
        >
          <Gallery pictures={pictures} onError={onError} />
        </ModalSheet>
      )}
    </>
  );
}

interface RowProps extends Props {
  readonly children: ReactNode;
}

/**
 * Puts the pictures of an exercise beside its row. They stay outside a pressable row, because
 * a screen reader cannot reach a button inside another button.
 */
export function ExercisePictureRow({ name, children }: RowProps) {
  return (
    <View style={styles.row}>
      <ExercisePicture name={name} />
      <View style={styles.rowContent}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md },
  rowContent: { flex: 1 },
  thumb: { width: 48, height: 48, borderRadius: radius.sm },
  pages: { alignItems: "center" },
  full: { borderRadius: radius.md },
  count: { textAlign: "center", marginTop: space.sm },
});
