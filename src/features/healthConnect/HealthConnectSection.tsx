import React, { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { useAlert } from "@shared/components/CustomAlert";
import { captureException, trackFeature } from "@shared/services/crashReporting";
import { loadFromStorage, STORAGE_KEYS } from "@shared/services/storage";
import { formatDateTime } from "@utils/format";
import { SettingsGroup, SettingsRow } from "@features/settings/components/SettingsRow";
import {
  connect,
  getAvailability,
  getGrantedTypes,
  openInstallPage,
  openSettings,
  type Availability,
} from "./healthConnect";
import { syncHealthConnect } from "./importer";
import { deleteHealthHistory, isKeepingHealthData, setKeepingHealthData } from "./dailyHealth";

const DESCRIPTION: Record<Exclude<Availability, "unsupported">, string> = {
  available:
    "Import weight, body fat, hydration and nutrition, and show steps, heart rate and sleep in Tracking and on Home. OwnGains only reads this data.",
  needs_install: "Install Health Connect to import your health data into OwnGains.",
  needs_update: "Update Health Connect to connect it to OwnGains.",
};

interface Props {
  readonly userId: string | null;
  readonly alert: ReturnType<typeof useAlert>["alert"];
}

const syncMessage = (imported: number, failed: boolean): string => {
  const noun = imported === 1 ? "entry" : "entries";
  const result =
    imported > 0 ? `Imported ${imported} new ${noun}.` : "Everything is up to date.";
  return failed
    ? `${result} Some data couldn't be imported. It will be retried on the next sync.`
    : result;
};

export default function HealthConnectSection({
  userId,
  alert,
}: Props): React.JSX.Element | null {
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [connected, setConnected] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [keep, setKeep] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setAvailability(await getAvailability());
      setConnected((await getGrantedTypes()).length > 0);
      setLastSync(
        userId ? await loadFromStorage<number>(STORAGE_KEYS.HEALTH_CONNECT_LAST_SYNC, userId) : null,
      );
      if (userId) setKeep(await isKeepingHealthData(userId));
    } catch (error) {
      captureException(error, { feature: "healthConnect" });
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // Install, update and permission changes happen in other apps, so the
  // screen keeps focus and only AppState sees the user come back.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const sync = async (): Promise<void> => {
    if (!userId) return;
    setBusy(true);
    try {
      const summary = await syncHealthConnect(userId, true);
      const failed = Boolean(summary?.failed.length);
      const message = syncMessage(summary?.imported ?? 0, failed);
      alert("Health Connect", message, undefined, failed ? "warning" : "success");
    } catch (error) {
      captureException(error, { feature: "healthConnect" });
      alert("Health Connect", "Couldn't read from Health Connect. Try again later.", undefined, "error");
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const toggleKeep = (on: boolean): void => {
    if (!userId) return;
    trackFeature("healthConnect", "keep", { on });
    setKeep(on);
    const saved = setKeepingHealthData(userId, on);
    if (on) {
      void saved.then(sync);
      return;
    }
    alert(
      "Delete saved health data?",
      "OwnGains stops copying new data from Health Connect. Your saved steps, heart rate and sleep can stay on this phone or be deleted now. Imported weight, body fat, hydration and meals stay in your logs.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            deleteHealthHistory(userId).catch((error: unknown) =>
              captureException(error, { feature: "healthConnect" }),
            );
          },
        },
      ],
      "warning",
    );
  };

  const handleConnect = async (): Promise<void> => {
    try {
      const granted = await connect();
      trackFeature("healthConnect", "connect", { granted: granted.length });
      if (granted.length > 0) await sync();
    } catch (error) {
      captureException(error, { feature: "healthConnect" });
    }
    void refresh();
  };

  if (!availability || availability === "unsupported") return null;

  if (availability !== "available" || !connected) {
    const action = {
      available: ["Connect", "Connect Health Connect", () => void handleConnect()],
      needs_update: ["Update Health Connect", "Update Health Connect in the Play Store", openInstallPage],
      needs_install: ["Install Health Connect", "Install Health Connect from the Play Store", openInstallPage],
    } as const;
    const [label, accessibilityLabel, onPress] = action[availability];
    return (
      <SettingsGroup title="Health Connect">
        <SettingsRow
          label={label}
          description={DESCRIPTION[availability]}
          disabled={busy}
          onPress={() => void onPress()}
          accessibilityLabel={accessibilityLabel}
        />
      </SettingsGroup>
    );
  }

  let lastSyncText = "Never";
  if (busy) lastSyncText = "Syncing…";
  else if (lastSync) lastSyncText = formatDateTime(lastSync);

  return (
    <SettingsGroup title="Health Connect">
      <SettingsRow label="Last sync" value={lastSyncText} />
      <SettingsRow
        label="Keep health data"
        description="Health Connect only lets OwnGains read the last 30 days. Keep a copy so older days remain. Weight, body fat, hydration and nutrition go into your logs. Steps, heart rate and sleep are stored on this phone only."
        disabled={busy || !userId}
        toggle={{
          value: keep,
          onChange: toggleKeep,
          label: "Keep a copy of Health Connect data",
        }}
      />
      {keep && (
        <SettingsRow
          label="Sync now"
          busy={busy}
          disabled={busy}
          onPress={() => void sync()}
          accessibilityLabel="Import new data from Health Connect now"
        />
      )}
      <SettingsRow
        label="Manage permissions"
        disabled={busy}
        onPress={() => void openSettings()}
        accessibilityLabel="Open Health Connect permissions"
      />
    </SettingsGroup>
  );
}
