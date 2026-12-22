import React from "react";
import { View, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import { Text } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type { WorkoutData } from "@shared/types";
import { useJointSessionContext } from "@shared/context/JointSessionContext";
import type { WatchTarget } from "@shared/context/hooks/useJointSession";
import type {
  Friend,
  FriendId,
  GrantedPermission,
  PermissionType,
} from "../services";
import type { makeStyles } from "../FriendsScreen";
import { FriendGrantedPermissions, FriendReceivedPermissions } from "./FriendPermissions";

interface ActionRowProps {
  readonly title: string;
  readonly sub: string;
  readonly tone?: string;
  readonly right?: React.ReactNode;
  readonly onPress?: () => void;
  readonly disabled?: boolean;
  readonly unavailable?: boolean;
  readonly last?: boolean;
  readonly accessibilityLabel?: string;
  readonly styles: ReturnType<typeof makeStyles>;
}

function ActionRow({
  title,
  sub,
  tone,
  right,
  onPress,
  disabled,
  unavailable,
  last = true,
  accessibilityLabel,
  styles,
}: ActionRowProps): React.JSX.Element {
  const rowStyle = [
    styles.actionRow,
    !last && styles.rowDivider,
    (unavailable || disabled) && { opacity: 0.6 },
  ];
  const content = (
    <>
      <View style={styles.actionRowText}>
        <Text style={[styles.actionRowTitle, tone ? { color: tone } : null]}>
          {title}
        </Text>
        <Text style={styles.actionRowSub}>{sub}</Text>
      </View>
      {right}
    </>
  );
  if (!onPress) return <View style={rowStyle}>{content}</View>;
  return (
    <TouchableOpacity
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      style={rowStyle}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
    >
      {content}
    </TouchableOpacity>
  );
}

interface LiveSessionActionProps {
  readonly selectedFriend: Friend | null;
  readonly friendSessionStatuses: Record<string | number, boolean>;
  readonly isWatching: boolean;
  readonly watchTarget: WatchTarget | null;
  readonly checkingActiveSession: boolean;
  readonly onWatch: (friend: Friend) => void;
  readonly onStopWatching: () => void;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly colors: ThemeColors;
}

function LiveSessionAction({
  selectedFriend,
  friendSessionStatuses,
  isWatching,
  watchTarget,
  checkingActiveSession,
  onWatch,
  onStopWatching,
  styles,
  colors,
}: LiveSessionActionProps): React.JSX.Element {
  const friendActive =
    !!friendSessionStatuses[selectedFriend?.id as number | string];
  const alreadyWatchingThis =
    isWatching && watchTarget?.friendId === String(selectedFriend?.id);

  const username = selectedFriend?.username;

  let row: React.JSX.Element;
  if (alreadyWatchingThis) {
    row = (
      <ActionRow
        title='Watching now'
        sub={`Switch to the Workout tab to see ${username}'s live session.`}
        tone={colors.info}
        styles={styles}
        right={
          <TouchableOpacity
            accessibilityRole='button'
            style={styles.textAction}
            onPress={onStopWatching}
          >
            <Text style={styles.textActionDanger}>Stop</Text>
          </TouchableOpacity>
        }
      />
    );
  } else if (friendActive) {
    row = (
      <ActionRow
        title='View current session'
        sub={`${username} is working out now. Watch their session live.`}
        onPress={() => selectedFriend && onWatch(selectedFriend)}
        disabled={checkingActiveSession}
        styles={styles}
        right={
          checkingActiveSession ? (
            <ActivityIndicator size='small' color={colors.accent} />
          ) : (
            <Icon name='chevronRight' color={colors.textMuted} />
          )
        }
      />
    );
  } else {
    row = (
      <ActionRow
        title='View current session'
        sub={`${username} isn't working out right now.`}
        unavailable
        styles={styles}
      />
    );
  }

  return (
    <>
      <Text style={styles.actionsTabSectionTitle}>Live session</Text>
      <View style={styles.group}>{row}</View>
    </>
  );
}

interface LiftTogetherActionProps {
  readonly selectedFriend: Friend | null;
  readonly friendSessionStatuses: Record<string | number, boolean>;
  readonly isInJointSession: boolean;
  readonly getInviteStatusForFriend: (friendId: number | string) => string;
  readonly onLeaveJointSession: () => void;
  readonly onSendInvite: (friend: Friend) => void;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly colors: ThemeColors;
}

function LiftTogetherAction({
  selectedFriend,
  friendSessionStatuses,
  isInJointSession,
  getInviteStatusForFriend,
  onLeaveJointSession,
  onSendInvite,
  styles,
  colors,
}: LiftTogetherActionProps): React.JSX.Element {
  const friendActive =
    !!friendSessionStatuses[selectedFriend?.id as number | string];
  const cs = getInviteStatusForFriend(selectedFriend?.id as number | string);
  const jointActive = isInJointSession && cs === "active";
  const jointElsewhere = isInJointSession && !jointActive;
  const busy = cs === "sending" || cs === "waiting";

  const username = selectedFriend?.username;

  let row: React.JSX.Element;
  if (jointActive) {
    row = (
      <ActionRow
        title='Joint session active'
        sub='Your sets are synced. Open the Workout tab.'
        tone={colors.success}
        styles={styles}
        right={
          <TouchableOpacity
            style={styles.textAction}
            onPress={onLeaveJointSession}
            accessibilityRole='button'
            accessibilityLabel='Leave joint session'
          >
            <Text style={styles.textActionDanger}>Leave</Text>
          </TouchableOpacity>
        }
      />
    );
  } else if (friendActive && !jointElsewhere) {
    row = (
      <ActionRow
        title={
          cs === "waiting" ? "Waiting for response…" : "Invite to lift together"
        }
        sub={`${username} is working out. Sync up!`}
        onPress={() => selectedFriend && onSendInvite(selectedFriend)}
        disabled={busy}
        styles={styles}
        right={
          busy ? (
            <ActivityIndicator size='small' color={colors.accent} />
          ) : (
            <Icon name='chevronRight' color={colors.textMuted} />
          )
        }
      />
    );
  } else {
    row = (
      <ActionRow
        title='Lift together'
        sub={
          jointElsewhere
            ? "You're already in a joint session with someone else."
            : `${username} is not currently in a workout session.`
        }
        unavailable
        styles={styles}
      />
    );
  }

  return (
    <>
      <Text style={styles.actionsTabSectionTitle}>Lift together</Text>
      <View style={styles.group}>{row}</View>
    </>
  );
}

interface FriendActionsTabProps {
  readonly selectedFriend: Friend | null;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly colors: ThemeColors;
  readonly workoutData: WorkoutData | null;
  readonly getGrantedPermission: (
    friendId: FriendId,
    type: PermissionType,
  ) => GrantedPermission | undefined;
  readonly isPermLoading: (
    friendId: FriendId,
    type: PermissionType,
  ) => boolean;
  readonly hasReceivedPermission: (
    friendId: FriendId,
    type: PermissionType,
  ) => boolean;
  readonly onGrantPermission: (friend: Friend, type: PermissionType) => void;
  readonly onRevokePermission: (friend: Friend, type: PermissionType) => void;
  readonly onGrantProgramPermission: (friend: Friend) => void;
  readonly onGrantMachinesPermission: (friend: Friend) => void;
  readonly friendSessionStatuses: Record<string | number, boolean>;
  readonly checkingActiveSession: boolean;
  readonly onWatchSession: (friend: Friend) => void;
  readonly hasOwnActiveSession: boolean;
  readonly getInviteStatusForFriend: (friendId: number | string) => string;
  readonly onSendInvite: (friend: Friend) => void;
  readonly onRemoveFriend: (friend: Friend) => void;
  readonly onBlockFriend: (friend: Friend) => void;
  readonly onReportFriend: (friend: Friend) => void;
  readonly onLeaveJointSession: () => void;
}

export function FriendActionsTab({
  selectedFriend,
  styles,
  colors,
  workoutData,
  getGrantedPermission,
  isPermLoading,
  hasReceivedPermission,
  onGrantPermission,
  onRevokePermission,
  onGrantProgramPermission,
  onGrantMachinesPermission,
  friendSessionStatuses,
  checkingActiveSession,
  onWatchSession,
  hasOwnActiveSession,
  getInviteStatusForFriend,
  onSendInvite,
  onRemoveFriend,
  onBlockFriend,
  onReportFriend,
  onLeaveJointSession,
}: FriendActionsTabProps): React.JSX.Element {
  const {
    isWatching,
    watchTarget,
    stopWatching,
    isInJointSession,
  } = useJointSessionContext();
  const showLiveSession = hasReceivedPermission(
    selectedFriend?.id,
    "watch_session",
  );
  const showLiftTogether =
    hasOwnActiveSession &&
    hasReceivedPermission(selectedFriend?.id, "joint_session");
  const username = selectedFriend?.username ?? "";
  const dangerActions = [
    {
      verb: "Remove",
      title: "Remove friend",
      sub: `Remove ${username} from your friends list`,
      onPress: onRemoveFriend,
    },
    {
      verb: "Block",
      title: "Block",
      sub: `Stop ${username} contacting you or seeing anything you share`,
      onPress: onBlockFriend,
    },
    {
      verb: "Report",
      title: "Report",
      sub: `Flag ${username} to whoever runs this server`,
      onPress: onReportFriend,
    },
  ];

  return (
    <ScrollView style={styles.modalScroll}>
      <View style={styles.actionsTabContent}>

        <FriendGrantedPermissions
          selectedFriend={selectedFriend}
          workoutData={workoutData}
          styles={styles}
          getGrantedPermission={getGrantedPermission}
          isPermLoading={isPermLoading}
          onGrantPermission={onGrantPermission}
          onGrantProgramPermission={onGrantProgramPermission}
          onGrantMachinesPermission={onGrantMachinesPermission}
          onRevokePermission={onRevokePermission}
        />

        <FriendReceivedPermissions
          selectedFriend={selectedFriend}
          styles={styles}
          hasReceivedPermission={hasReceivedPermission}
        />

        {showLiveSession && (
          <LiveSessionAction
            selectedFriend={selectedFriend}
            friendSessionStatuses={friendSessionStatuses}
            isWatching={isWatching}
            watchTarget={watchTarget}
            checkingActiveSession={checkingActiveSession}
            onWatch={onWatchSession}
            onStopWatching={stopWatching}
            styles={styles}
            colors={colors}
          />
        )}

        {showLiftTogether && (
          <LiftTogetherAction
            selectedFriend={selectedFriend}
            friendSessionStatuses={friendSessionStatuses}
            isInJointSession={isInJointSession}
            getInviteStatusForFriend={getInviteStatusForFriend}
            onLeaveJointSession={onLeaveJointSession}
            onSendInvite={onSendInvite}
            styles={styles}
            colors={colors}
          />
        )}

        <Text style={styles.actionsTabSectionTitle}>Danger zone</Text>
        <View style={styles.group}>
          {dangerActions.map((action, i) => (
            <ActionRow
              key={action.verb}
              title={action.title}
              sub={action.sub}
              tone={colors.error}
              onPress={() => selectedFriend && action.onPress(selectedFriend)}
              accessibilityLabel={`${action.verb} ${
                selectedFriend?.username ?? "user"
              }`}
              last={i === dangerActions.length - 1}
              styles={styles}
            />
          ))}
        </View>
      </View>
    </ScrollView>
  );
}
