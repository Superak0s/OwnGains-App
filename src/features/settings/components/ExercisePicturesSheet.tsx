import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { Text, TextInput } from "@shared/components/Text";
import ModalSheet from "@shared/components/ModalSheet";
import { Button, radius, space } from "@shared/components/ui";
import { showToast } from "@shared/components/toast";
import { userFacingError } from "@shared/services/apiError";
import {
  importPictureZip,
  loadGitHubPictures,
  PictureSourceError,
  removePictures,
  usePictureSource,
} from "@shared/services/exercisePictures";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";

const pictureCount = (count: number) => `${count} ${count === 1 ? "picture" : "pictures"}`;

interface Props {
  readonly visible: boolean;
  readonly onClose: () => void;
}

export default function ExercisePicturesSheet({ visible, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const source = usePictureSource();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = source?.kind === "github" ? `https://github.com/${source.name}` : "";
  const address = draft ?? saved;

  const close = () => {
    setDraft(null);
    setError(null);
    onClose();
  };

  const run = async (job: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      const done = await job();
      if (!done) return;
      showToast(done);
      close();
    } catch (err) {
      setError(
        err instanceof PictureSourceError
          ? err.message
          : userFacingError(err, "That didn't work. Try again."),
      );
    } finally {
      setBusy(false);
    }
  };

  const load = async () => `${pictureCount(await loadGitHubPictures(address))} loaded`;

  const chooseZip = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      // Android file providers often report the wrong type for a zip, so the name is checked instead.
      type: "*/*",
      copyToCacheDirectory: true,
      multiple: false,
    });
    const asset = picked.assets?.[0];
    if (!asset) return null;
    if (!/\.zip$/i.test(asset.name)) {
      throw new PictureSourceError("Choose a file that ends in .zip.");
    }
    return `${pictureCount(await importPictureZip(asset.uri, asset.name))} loaded`;
  };

  const remove = async () => {
    await removePictures();
    return "Exercise pictures removed";
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={close}
      title="Exercise pictures"
      confirmText={busy ? "Loading…" : "Load pictures"}
      onConfirm={() => void run(load)}
      confirmDisabled={busy || !address.trim()}
      scrollable
    >
      {source ? (
        <View style={styles.source}>
          <Text style={styles.sourceText}>
            {`${pictureCount(source.count)} from ${source.name}`}
          </Text>
          <Button
            label="Remove"
            variant="danger"
            size="sm"
            disabled={busy}
            onPress={() => void run(remove)}
          />
        </View>
      ) : null}
      <Text style={styles.note}>
        Show your own pictures on your exercises. Create a public GitHub repository, add your
        pictures, and enter its address here. Or choose a zip file with your pictures.
      </Text>
      <Text style={styles.note}>
        Name each picture after its exercise, like Barbell Curl.jpg, or put it in a folder with that
        name. For more than one, add numbers, like Barbell Curl_0.jpg and Barbell Curl_1.jpg. JPG,
        PNG and WebP work, up to 5 MB each.
      </Text>
      <Text style={styles.note}>
        Anyone can see a public repository. Use only pictures you made or have permission to use.
        The whole repository downloads once from GitHub, which sees your IP address, and its
        pictures stay on your phone. Load it again after you change them.
      </Text>
      <TextInput
        style={styles.input}
        value={address}
        onChangeText={setDraft}
        placeholder="https://github.com/name/repository"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="GitHub repository address"
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={300}
      />
      <Button
        label="Choose a zip file"
        variant="quiet"
        full
        disabled={busy}
        onPress={() => void run(chooseZip)}
      />
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    source: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      marginBottom: space.lg,
    },
    sourceText: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    note: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginBottom: space.md },
    input: {
      backgroundColor: colors.inputBackground,
      color: colors.textPrimary,
      borderRadius: radius.md,
      padding: space.md,
      fontSize: 16,
      marginBottom: space.md,
    },
    error: { fontSize: 14, color: colors.error, marginTop: space.md },
  });
