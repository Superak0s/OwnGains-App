import { useState } from "react";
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
  /** A tap opens all pictures of the exercise, to swipe through. */
  readonly enlargeable?: boolean;
}

/** The first of the user's own pictures of an exercise. Renders nothing when there is none. */
export function ExercisePicture({ name, enlargeable = false }: Props) {
  const [failed, setFailed] = useState<string[]>([]);
  const pictures = useExercisePictures(name).filter(({ uri }) => !failed.includes(uri));
  const [open, setOpen] = useState(false);

  const first = pictures[0];
  if (!first) return null;
  const onError = (uri: string) => setFailed((uris) => [...uris, uri]);

  const thumb = (
    <Image
      source={first}
      recyclingKey={first.uri}
      style={styles.thumb}
      onError={() => onError(first.uri)}
    />
  );
  if (!enlargeable) return thumb;

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Show pictures of ${name}`}
        onPress={() => setOpen(true)}
      >
        {thumb}
      </TouchableOpacity>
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
    </>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 48, height: 48, borderRadius: radius.sm },
  pages: { alignItems: "center" },
  full: { borderRadius: radius.md },
  count: { textAlign: "center", marginTop: space.sm },
});
