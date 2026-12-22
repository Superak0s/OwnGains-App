import { useState } from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import { Image } from "expo-image";
import ModalSheet from "./ModalSheet";
import { radius, space } from "./ui";
import { useExercisePictures, type ExercisePictureSource } from "@shared/services/exercisePictures";

interface FullPictureProps {
  readonly source: ExercisePictureSource;
  readonly label: string;
}

function FullPicture({ source, label }: FullPictureProps) {
  const [ratio, setRatio] = useState(4 / 3);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Image
      source={source}
      accessibilityLabel={label}
      style={[styles.full, { aspectRatio: ratio }]}
      onLoad={({ source: { width, height } }) => setRatio(width / height)}
      onError={() => setFailed(true)}
    />
  );
}

interface Props {
  readonly name: string;
  /** A tap opens all pictures of the exercise. */
  readonly enlargeable?: boolean;
}

/** The first of the user's own pictures of an exercise. Renders nothing when there is none. */
export function ExercisePicture({ name, enlargeable = false }: Props) {
  const pictures = useExercisePictures(name);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const first = pictures[0];
  if (!first || first.uri === failedUri) return null;

  const thumb = (
    <Image
      source={first}
      recyclingKey={first.uri}
      style={styles.thumb}
      onError={() => setFailedUri(first.uri)}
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
        {pictures.map((picture, index) => (
          <FullPicture
            key={picture.uri}
            source={picture}
            label={`Picture ${index + 1} of ${pictures.length}`}
          />
        ))}
      </ModalSheet>
    </>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 48, height: 48, borderRadius: radius.sm },
  full: { width: "100%", borderRadius: radius.md, marginBottom: space.md },
});
