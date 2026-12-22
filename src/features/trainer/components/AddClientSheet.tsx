import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { Icon } from "@shared/components/Icon";
import { Button, Row, radius, space } from "@shared/components/ui";
import ModalSheet from "@shared/components/ModalSheet";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { captureException } from "@shared/services/crashReporting";
import { friendsApi } from "@features/friends/services";
import type { UserSearchResult } from "@features/friends/types";
import { MIN_USER_SEARCH_LENGTH } from "@features/friends/utils";
import { parseFriendQrPayload } from "@features/friends/services/qrFriendCode";

interface AddClientSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onPick: (user: UserSearchResult) => void;
  /** User ids that are already clients or already have a pending request. */
  readonly takenIds: ReadonlySet<string>;
}

export default function AddClientSheet({
  visible,
  onClose,
  onPick,
  takenIds,
}: AddClientSheetProps): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [searched, setSearched] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  useEffect(() => {
    if (visible) return;
    setScanning(false);
    setScanError(null);
    setQuery("");
    setResults([]);
    setFailed(false);
    setSearched(false);
  }, [visible]);

  const canSearch = query.trim().length >= MIN_USER_SEARCH_LENGTH;

  const search = async () => {
    if (!canSearch) return;
    setSearching(true);
    setFailed(false);
    try {
      setResults(await friendsApi.searchUsers(query.trim(), 20));
      setSearched(true);
    } catch (error) {
      captureException(error, { stage: "trainerSearchUsers" });
      setFailed(true);
    } finally {
      setSearching(false);
    }
  };

  const startScan = async () => {
    setScanError(null);
    if (!cameraPermission?.granted && !(await requestCameraPermission()).granted) {
      setScanError("Camera access is needed to scan a QR code. You can enable it in your device settings.");
      return;
    }
    setScanning(true);
  };

  const onScanned = ({ data }: BarcodeScanningResult) => {
    const payload = parseFriendQrPayload(data);
    if (!payload) {
      setScanError("That isn't an OwnGains QR code. Ask your client to open My QR Code in Friends.");
      return;
    }
    if (takenIds.has(String(payload.id))) {
      setScanError(`${payload.username} is already added.`);
      return;
    }
    setScanning(false);
    onPick({ id: payload.id, username: payload.username });
  };

  if (scanning)
    return (
      <ModalSheet visible={visible} onClose={() => setScanning(false)} title="Scan client's QR code" fullHeight>
        <View style={styles.scanner}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={scanError ? undefined : onScanned}
          />
        </View>
        <Text style={styles.hint}>
          {scanError ?? "Point your camera at the QR code under My QR Code in their Friends tab"}
        </Text>
        {scanError && <Button label="Scan again" full onPress={() => setScanError(null)} />}
      </ModalSheet>
    );

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Add client"
      subtitle="The request asks them to make you their trainer. Accepting also makes you friends."
    >
      <View style={styles.searchRow}>
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            setResults([]);
            setSearched(false);
          }}
          onSubmitEditing={() => void search()}
          placeholder="Username"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Client username"
        />
        <Button
          label="Search"
          style={styles.searchButton}
          disabled={!canSearch}
          onPress={() => void search()}
          accessibilityLabel="Search users"
        />
        <TouchableOpacity
          style={styles.scanButton}
          onPress={() => void startScan()}
          accessibilityRole="button"
          accessibilityLabel="Scan a client's QR code"
        >
          <Icon name="camera" color={colors.accent} />
        </TouchableOpacity>
      </View>
      {scanError && <Text style={styles.hint}>{scanError}</Text>}
      {searching && <ActivityIndicator color={colors.accent} />}
      {failed && <Text style={styles.hint}>Search failed. Try again.</Text>}
      {searched && !searching && results.length === 0 && (
        <Text style={styles.hint}>No users found.</Text>
      )}
      {results.map((user, i) => {
        const taken = takenIds.has(String(user.id));
        return (
          <TouchableOpacity
            key={String(user.id)}
            onPress={() => onPick(user)}
            disabled={taken}
            accessibilityRole="button"
            accessibilityState={{ disabled: taken }}
            accessibilityLabel={
              taken ? `${user.username}, already added` : `Send ${user.username} a trainer request`
            }
          >
            <Row
              title={user.username}
              last={i === results.length - 1}
              right={
                <Text style={taken ? styles.resultTaken : styles.resultAction}>
                  {taken ? "Already added" : "Send request"}
                </Text>
              }
            />
          </TouchableOpacity>
        );
      })}
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    searchRow: { flexDirection: "row", gap: space.sm, marginBottom: space.md },
    input: {
      flex: 1,
      minHeight: 48,
      paddingHorizontal: space.md,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      backgroundColor: colors.inputBackground,
      color: colors.textPrimary,
      fontSize: 16,
    },
    searchButton: { minHeight: 48 },
    scanButton: {
      minHeight: 48,
      minWidth: 48,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.inputBorder,
    },
    scanner: {
      flex: 1,
      minHeight: 420,
      borderRadius: radius.lg,
      overflow: "hidden",
      backgroundColor: colors.background,
    },
    hint: { color: colors.textMuted, fontSize: 14, marginVertical: space.sm },
    resultAction: { color: colors.accent, fontSize: 14, fontWeight: "600" },
    resultTaken: { color: colors.textMuted, fontSize: 14 },
  });
