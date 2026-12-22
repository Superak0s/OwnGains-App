import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "@shared/components/Text";
import { trackingRelayApi } from "@features/trainer/services";
import { safetyCode } from "@features/trainer/utils/trackingCrypto";
import { reportAndReturn } from "@shared/services/crashReporting";
import { PermissionRow } from "./PermissionRow";
import type { WorkoutData } from "@shared/types";
import type {
  Friend,
  FriendId,
  GrantedPermission,
  PermissionType,
} from "../services";
import type { makeStyles } from "../FriendsScreen";

function getShareProgramDescription(
  username: string | undefined,
  workoutData: WorkoutData | null,
): string {
  if (!workoutData)
    return "No program loaded. Load a workout program first to share it.";
  const wd = workoutData as WorkoutData & { people?: string[] };
  const split = wd.split ?? wd.people;
  return `Share your current program (${split?.join("/")}, ${wd.totalDays} days) with ${username}.`;
}

export const PERMISSION_TYPES: Array<{
  type: PermissionType;
  title: string;
  /** Title for the "what they granted you" list, where it reads differently. */
  receivedTitle?: string;
  describe: (
    username: string | undefined,
    workoutData: WorkoutData | null,
  ) => string;
}> = [
  {
    type: "trainer",
    title: "Trainer Access",
    describe: (username) =>
      `Let ${username} log workouts for you, edit your program, and see your workout history, analytics and notes.`,
  },
  {
    type: "tracking",
    title: "Tracking Access",
    describe: (username) =>
      `Send ${username} your tracking data, end to end encrypted. Needs Trainer Access.`,
  },
  {
    type: "history",
    title: "History Access",
    describe: (username) =>
      `Let ${username} view your workout history calendar and session details.`,
  },
  {
    type: "analytics",
    title: "Analytics Access",
    describe: (username) =>
      `Let ${username} view your workout analytics and progress charts. Turns on History Access too.`,
  },
  {
    type: "program",
    title: "Share My Program",
    receivedTitle: "Shared Program",
    describe: getShareProgramDescription,
  },
  {
    type: "joint_session",
    title: "Joint Session",
    describe: (username) =>
      `Let ${username} invite you to lift together when you're both working out.`,
  },
  {
    type: "watch_session",
    title: "Watch Session",
    describe: (username) =>
      `Let ${username} watch your active workout session live.`,
  },
  {
    type: "machines",
    title: "Share My Machine Names",
    receivedTitle: "Shared Machine Names",
    describe: (username) =>
      `Send ${username} the machine names in your program, so they can add them in one tap when you train at the same gym.`,
  },
];

export const PERMISSION_GROUPS: ReadonlyArray<{
  label: string;
  types: readonly PermissionType[];
}> = [
  { label: "Coaching", types: ["trainer", "tracking"] },
  { label: "Progress", types: ["history", "analytics", "program"] },
  { label: "Live workouts", types: ["joint_session", "watch_session"] },
  { label: "Same gym", types: ["machines"] },
];

/** Types that must be granted alongside `type` for it to work. */
export const permissionPrerequisites = (
  type: PermissionType,
): PermissionType[] => (type === "analytics" ? ["history"] : []);

export const trainerGrantConfirmation = (username: string) => ({
  title: `Make ${username} your trainer?`,
  message: `${username} will be able to start and log workouts as you, change sets in your sessions, edit your program, watch your workouts live, and see your full workout history, analytics and notes. They can't access your account settings or delete your workout history. You can revoke this at any time.`,
});

export const TRACKED_CATEGORIES =
  "body weight, body fat, body and custom measurements, hydration, macros and nutrition goals, injuries, soreness, muscle notes, menstrual cycle and progress photos";

export const trackingGrantConfirmation = (username: string) => ({
  title: `Share your tracking with ${username}?`,
  message: `Your phone will send ${username} your ${TRACKED_CATEGORIES}, and keep sending updates. It is encrypted so only ${username}'s phone can read it, not the server. ${username} keeps a copy on their phone until you turn this off or end Trainer Access.`,
});

/** The codes of the trainer's devices, to compare with the code on the trainer's phone. */
function TrackingSafetyCodes({
  trainerId,
  styles,
}: {
  readonly trainerId: FriendId;
  readonly styles: ReturnType<typeof makeStyles>;
}): React.JSX.Element | null {
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => {
    let active = true;
    void trackingRelayApi
      .getRecipients()
      .catch(reportAndReturn([], { stage: "trackingSafetyCodes" }))
      .then((recipients) => {
        const keys = recipients.find((r) => r.trainerId === String(trainerId))?.keys ?? [];
        if (active) setCodes(keys.map((k) => safetyCode([k.publicKey])));
      });
    return () => {
      active = false;
    };
  }, [trainerId]);
  if (!codes) return null;
  return (
    <Text style={styles.actionsTabSectionHint}>
      {codes.length === 0
        ? "Nothing is sent until your trainer opens Clients on their phone."
        : `Safety code: ${codes.join(", ")}. Check that your trainer's client page shows the same code. If it does, only their phone can read your data.`}
    </Text>
  );
}

interface FriendGrantedPermissionsProps {
  readonly selectedFriend: Friend | null;
  readonly workoutData: WorkoutData | null;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly getGrantedPermission: (
    friendId: FriendId,
    type: PermissionType,
  ) => GrantedPermission | undefined;
  readonly isPermLoading: (
    friendId: FriendId,
    type: PermissionType,
  ) => boolean;
  readonly onGrantPermission: (friend: Friend, type: PermissionType) => void;
  readonly onGrantProgramPermission: (friend: Friend) => void;
  readonly onGrantMachinesPermission: (friend: Friend) => void;
  readonly onRevokePermission: (friend: Friend, type: PermissionType) => void;
}

export function FriendGrantedPermissions({
  selectedFriend,
  workoutData,
  styles,
  getGrantedPermission,
  isPermLoading,
  onGrantPermission,
  onGrantProgramPermission,
  onGrantMachinesPermission,
  onRevokePermission,
}: FriendGrantedPermissionsProps): React.JSX.Element {
  const friendId = selectedFriend?.id;
  const isGranted = (type: PermissionType) =>
    !!getGrantedPermission(friendId, type);
  const grantedCount = PERMISSION_TYPES.filter((p) => isGranted(p.type)).length;
  const grant = (type: PermissionType) => {
    if (!selectedFriend) return;
    for (const prerequisite of permissionPrerequisites(type))
      if (!isGranted(prerequisite))
        onGrantPermission(selectedFriend, prerequisite);
    if (type === "program") onGrantProgramPermission(selectedFriend);
    else if (type === "machines") onGrantMachinesPermission(selectedFriend);
    else onGrantPermission(selectedFriend, type);
  };
  return (
    <>
      <Text style={styles.actionsTabSectionTitle}>
        Permissions for {selectedFriend?.username}
      </Text>
      <Text style={styles.actionsTabSectionHint}>
        {grantedCount === 0
          ? `${selectedFriend?.username} can't see anything of yours yet. Turn on what you want to share.`
          : `${selectedFriend?.username} has ${grantedCount} of ${PERMISSION_TYPES.length}. Turn one off to take it back straight away.`}
      </Text>

      {PERMISSION_GROUPS.map(({ label, types }) => (
        <React.Fragment key={label}>
          <Text style={styles.permissionGroupLabel}>{label}</Text>
          <View style={styles.group}>
            {PERMISSION_TYPES.filter((p) => types.includes(p.type)).map(
              ({ type, title, describe }) => (
                <React.Fragment key={type}>
                  <PermissionRow
                    title={title}
                    description={describe(selectedFriend?.username, workoutData)}
                    friendName={selectedFriend?.username}
                    granted={isGranted(type)}
                    loading={isPermLoading(friendId, type)}
                    last={type === types.at(-1)}
                    onGrant={() => grant(type)}
                    onRevoke={() => {
                      if (selectedFriend) onRevokePermission(selectedFriend, type);
                    }}
                  />
                  {type === "tracking" && isGranted(type) && (
                    <TrackingSafetyCodes trainerId={friendId} styles={styles} />
                  )}
                </React.Fragment>
              ),
            )}
          </View>
        </React.Fragment>
      ))}
    </>
  );
}

interface FriendReceivedPermissionsProps {
  readonly selectedFriend: Friend | null;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly hasReceivedPermission: (
    friendId: FriendId,
    type: PermissionType,
  ) => boolean;
}

export function FriendReceivedPermissions({
  selectedFriend,
  styles,
  hasReceivedPermission,
}: FriendReceivedPermissionsProps): React.JSX.Element {
  const received = PERMISSION_TYPES.filter(({ type }) =>
    hasReceivedPermission(selectedFriend?.id, type),
  );
  return (
    <>
      <Text style={styles.actionsTabSectionTitle}>
        {selectedFriend?.username}'s permissions for you
      </Text>
      <Text style={styles.actionsTabSectionHint}>
        {received.length === 0
          ? `${selectedFriend?.username} hasn't shared anything with you yet.`
          : `What ${selectedFriend?.username} has allowed you to do.`}
      </Text>

      {received.length > 0 && (
        <View style={styles.group}>
          {received.map(({ type, title, receivedTitle }, i) => (
            <PermissionRow
              key={type}
              title={receivedTitle ?? title}
              description={`${selectedFriend?.username} has granted you this.`}
              last={i === received.length - 1}
              granted
              readOnly
            />
          ))}
        </View>
      )}
    </>
  );
}
