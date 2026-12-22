import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import ScreenTitle from "@shared/components/ScreenTitle";
import InboxButton from "@features/messages/InboxButton";
import { useMessages } from "@features/messages/MessagesContext";
import { trackScreenView, captureException, reportAndReturn, trackFeature } from "@shared/services/crashReporting";
import { trainerApi, type TrainerRequest } from "@features/trainer/services";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  type TextInputInstance,
} from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import QRCode from "react-native-qrcode-svg";
import { useAuth } from "@shared/context/AuthContext";
import { isServerless } from "@shared/services/appMode";
import { useWorkoutPick } from "@shared/context/WorkoutContext";
import { useJointSessionContext } from "@shared/context/JointSessionContext";
import { useTheme } from "@shared/context/ThemeContext";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type { SocketSubscriber } from "@shared/context/hooks/useRealtimeSocket";
import type { WatchTarget } from "@shared/context/hooks/useJointSession";
import ModalSheet from "@shared/components/ModalSheet";
import { Icon } from "@shared/components/Icon";
import { Button, EmptyState, Row } from "@shared/components/ui";
import UniversalCalendar from "@shared/components/UniversalCalendar";
import ScrollTabBar from "@shared/components/ScrollTabBar";
import { useAlert } from "@shared/components/CustomAlert";
import { getActiveTrainee, setActiveTrainee } from "@shared/services/trainerEvents";
import ExerciseAnalytics from "@features/analytics/components/ExerciseAnalytics";
import LiveSessionTab from "./components/LiveSessionTab";
import { InviteBanner } from "./components/InviteBanner";
import { LiftTogetherButton } from "./components/LiftTogetherButton";
import { trackingGrantConfirmation, trainerGrantConfirmation } from "./components/FriendPermissions";
import {
  RequestsPendingWidget,
  RequestsSentWidget,
} from "./components/RequestWidgets";
import { SearchUsersWidget } from "./components/SearchWidgets";
import { FriendTabsBar } from "./components/FriendTabsBar";
import ScheduleWidget from "@features/schedule/ScheduleWidget";
import { FriendProgramTab } from "./components/FriendProgramTab";
import { FriendActionsTab } from "./components/FriendActionsTab";
import SessionDetailsSheet, {
  loadFriendSessionDetails,
} from "./components/SessionDetailsSheet";
import { sessionTitle } from "@shared/components/SessionDetails";
import { friendsApi, sharingApi } from "./services";
import ReportUserSheet from "./components/ReportUserSheet";
import { MIN_USER_SEARCH_LENGTH, programPayload } from "./utils";
import { sharedMachinesPayload } from "./machineSharing";
import { formatTime } from "@utils/timeEstimation";
import { formatClockTime, formatDate, toDateString } from "@utils/format";
import { dayLabel } from "@utils/dayCarryOver";
import {
  buildFriendQrPayload,
  parseFriendQrPayload,
} from "./services/qrFriendCode";
import { useWidgets, useWidgetBoard } from "@shared/context/hooks/useWidgets";
import WidgetGallery from "@shared/components/widgets/WidgetGallery";
import WidgetEditButton from "@shared/components/widgets/WidgetEditButton";
import {
  WidgetPullHint,
  WidgetEditHeader,
} from "@shared/components/widgets/WidgetBoardChrome";
import WidgetsPanel from "@shared/components/widgets/WidgetsPanel";
import { embedInstance } from "@shared/components/widgets/embedWidget";
import {
  FRIENDS_TABS,
  FRIENDS_WIDGET_REGISTRY,
  DEFAULT_FRIENDS_WIDGETS,
  type FriendsWidgetType,
  REQUESTS_WIDGET_REGISTRY,
  DEFAULT_REQUESTS_WIDGETS,
  type RequestsWidgetType,
} from "./widgets";
import { STORAGE_KEYS } from "@shared/services/storage";
import type {
  Friend,
  FriendId,
  GrantedPermission,
  ReceivedPermission,
  PendingFriendRequest,
  PermissionType,
  SentFriendRequest,
} from "./services";
import type {
  ProgramData,
  ReceivedProgram,
  SessionRecord,
  UserSearchResult,
  UserRef,
} from "./types";
import type {
  WidgetInstance,
  WidgetDefinition,
  WorkoutData,
} from "@shared/types";
import { Avatar } from "@shared/components/Avatar";
import { userFacingError } from "@shared/services/apiError";
import { programApi } from "@features/plan/services";
import { SCREEN_PADDING } from "@shared/layout";

const SHARED_STATUS_TTL_MS = 10_000;
const STATUS_BATCH_SIZE = 100;

// Each friends widget on Home mounts its own FriendsScreen. They share one
// status sweep rather than each spending a request per friend.
let sharedStatuses: {
  key: string;
  fetchedAt: number;
  statuses: Promise<Record<string | number, boolean>>;
} | null = null;

function fetchFriendSessionStatuses(
  friends: Friend[],
  key: string,
): Promise<Record<string | number, boolean>> {
  if (
    sharedStatuses?.key === key &&
    Date.now() - sharedStatuses.fetchedAt < SHARED_STATUS_TTL_MS
  ) {
    return sharedStatuses.statuses;
  }
  const batches: Friend[][] = [];
  for (let i = 0; i < friends.length; i += STATUS_BATCH_SIZE)
    batches.push(friends.slice(i, i + STATUS_BATCH_SIZE));
  const statuses = Promise.all(
    batches.map((batch) =>
      sharingApi.getFriendSessionStatuses(batch.map((f) => f.id)),
    ),
  )
    .then((maps) => Object.assign({}, ...maps))
    .catch(reportAndReturn({}, { stage: "friendSessionStatuses" }));
  sharedStatuses = { key, fetchedAt: Date.now(), statuses };
  return statuses;
}

type FriendsBoardWidgetType = FriendsWidgetType | RequestsWidgetType;

type FriendsBoard = ReturnType<typeof useWidgets<FriendsBoardWidgetType>>;

// Each tab's board is generic over its own widget-type union, so the boards
// only share a type once `addWidget` is widened back to the full union.
function toFriendsBoard<T extends FriendsBoardWidgetType>(
  board: ReturnType<typeof useWidgets<T>>,
): FriendsBoard {
  return { ...board, addWidget: (type) => board.addWidget(type as T) };
}

function useFriendSessionStatuses(
  friends: Friend[],
  subscribeToSocket: (handler: SocketSubscriber) => () => void,
  loadFriendsFn?: () => void,
): Record<string | number, boolean> {
  const [statuses, setStatuses] = useState<Record<string | number, boolean>>(
    {},
  );
  const friendIds = useMemo(
    () => friends.map((f) => f.id).join(","),
    [friends],
  );

  const refresh = useCallback(
    async (isCurrent: () => boolean) => {
      if (!friends.length) {
        setStatuses({});
        return;
      }
      const map = await fetchFriendSessionStatuses(friends, friendIds);
      if (isCurrent()) setStatuses(map);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on friendIds so a refetched but unchanged list doesn't refetch every status
    [friendIds],
  );

  useEffect(() => {
    let current = true;
    void refresh(() => current);
    return () => {
      current = false;
    };
  }, [refresh]);

  useEffect(
    () =>
      subscribeToSocket((msg) => {
        if (msg.type === "friend_request_received") {
          loadFriendsFn?.();
          return;
        }
        if (
          msg.type !== "friend_session_started" &&
          msg.type !== "friend_session_ended"
        ) {
          return;
        }
        const friendId = msg.friendId as number | string;
        setStatuses((prev) => ({
          ...prev,
          [friendId]: msg.type === "friend_session_started",
        }));
      }),
    [subscribeToSocket, loadFriendsFn],
  );

  return statuses;
}

interface FriendsListWidgetProps {
  readonly friends: Friend[];
  readonly friendSessionStatuses: Record<string | number, boolean>;
  readonly hasOwnActiveSession: boolean;
  readonly getInviteStatusForFriend: (friendId: number | string) => string;
  readonly isWatching: boolean;
  readonly watchTarget: WatchTarget | null;
  readonly onSelectFriend: (friend: Friend) => void;
  readonly onFindFriends: () => void;
  readonly onSendInvite: (friend: Friend) => void;
  readonly styles: ReturnType<typeof makeStyles>;
  readonly colors: ThemeColors;
  readonly loadFailed: boolean;
  readonly onRetry: () => void;
}

const FriendsListWidget = React.memo(function FriendsListWidget({
  friends,
  friendSessionStatuses,
  hasOwnActiveSession,
  getInviteStatusForFriend,
  isWatching,
  watchTarget,
  onSelectFriend,
  onFindFriends,
  onSendInvite,
  styles,
  colors,
  loadFailed,
  onRetry,
}: FriendsListWidgetProps): React.JSX.Element {
  return (
    <View>
      <Text style={styles.subsectionTitle}>Your friends ({friends.length})</Text>
      {friends.length === 0 && loadFailed && (
        <EmptyState
          title="Couldn't load your friends"
          text='Check your connection and try again.'
          style={styles.emptyState}
        >
          <Button label='Retry' onPress={onRetry} />
        </EmptyState>
      )}
      {friends.length === 0 && !loadFailed && (
        <EmptyState
          title='No friends yet'
          text='Search for users to add friends and share your progress'
          style={styles.emptyState}
        >
          <Button label='Find friends' onPress={onFindFriends} />
        </EmptyState>
      )}
      {friends.length > 0 && (
        <ScrollView
          style={styles.friendListBounded}
          nestedScrollEnabled
        >
          {friends.map((friend, i) => {
            const friendIsWorkingOut = !!friendSessionStatuses[friend.id];
            const cardStatus = getInviteStatusForFriend(friend.id);
            const showLiftButton =
              hasOwnActiveSession &&
              friendIsWorkingOut &&
              cardStatus !== "active";
            const isBeingWatched =
              isWatching && watchTarget?.friendId === String(friend.id);
            let metaText = `Friends since ${formatDate(friend.createdAt)}`;
            let metaTone: string | undefined;
            if (cardStatus === "active") {
              metaText = "Together";
              metaTone = colors.success;
            } else if (isBeingWatched) {
              metaText = "Watching their session";
              metaTone = colors.info;
            } else if (friendIsWorkingOut) {
              metaText = "Working out now";
              metaTone = colors.success;
            }

            return (
              <TouchableOpacity
                accessibilityRole='button'
                key={String(friend.id)}
                style={[
                  styles.personRow,
                  i < friends.length - 1 && styles.rowDivider,
                ]}
                onPress={() => onSelectFriend(friend)}
                activeOpacity={0.85}
              >
                <View style={styles.friendInfo}>
                  <Avatar
                    name={friend.username}
                    size={44}
                    userId={friend.id}
                    photoHash={friend.photoHash}
                  />
                  <View style={styles.friendDetails}>
                    <Text style={styles.friendName}>{friend.username}</Text>
                    <Text
                      style={[
                        styles.friendMeta,
                        metaTone ? { color: metaTone } : null,
                      ]}
                    >
                      {metaText}
                    </Text>
                  </View>
                </View>
                <View style={styles.rowActions}>
                  {showLiftButton && (
                    <LiftTogetherButton
                      small
                      status={cardStatus}
                      onPress={() => onSendInvite(friend)}
                    />
                  )}
                  <Icon name='chevronRight' color={colors.textMuted} />
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
});

export default function FriendsScreen({
  embedWidget,
}: {
  readonly embedWidget?: FriendsWidgetType | RequestsWidgetType;
} = {}): React.JSX.Element {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { user } = useAuth();
  const { workoutData, workoutStartTime, currentSessionId, saveWorkoutData } =
    useWorkoutPick(
      "workoutData",
      "workoutStartTime",
      "currentSessionId",
      "saveWorkoutData",
    );

  const {
    isInJointSession,
    jointSession,
    pendingJointInvite,
    jointInviteStatus,
    sendJointInvite,
    acceptJointInvite,
    declineJointInvite,
    leaveJointSession,
    isWatching,
    watchTarget,
    startWatching,
    stopWatching,
    subscribeToSocket,
  } = useJointSessionContext();

  const { alert, AlertComponent } = useAlert();

  const alertError = useCallback(
    (message: string, onPress?: () => void): void =>
      alert("Error", message, [{ text: "OK", onPress }], "error"),
    [alert],
  );

  const confirmDestructive = (
    title: string,
    message: string,
    confirmText: string,
    run: () => Promise<void>,
    failureMessage: string,
  ): void =>
    alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: confirmText,
          style: "destructive",
          onPress: async () => {
            try {
              await run();
            } catch (e) {
              alertError(userFacingError(e, failureMessage));
            }
          },
        },
      ],
      "warning",
    );

  const confirmLeaveJointSession = (): void =>
    confirmDestructive(
      "Leave joint session?",
      "You and your partner will stop seeing each other's progress. Your own sets stay logged.",
      "Leave",
      leaveJointSession,
      "Couldn't leave the joint session",
    );
  const [reportTarget, setReportTarget] = useState<UserRef | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<string>("friends");
  useEffect(() => {
    trackScreenView(`Friends/${activeTab}`);
  }, [activeTab]);

  const friendsBoard = useWidgets<FriendsWidgetType>(user?.id ?? null, {
    registry: FRIENDS_WIDGET_REGISTRY,
    defaults: DEFAULT_FRIENDS_WIDGETS,
    storageKey: STORAGE_KEYS.FRIENDS_TAB_WIDGETS,
  });
  const requestsBoard = useWidgets<RequestsWidgetType>(user?.id ?? null, {
    registry: REQUESTS_WIDGET_REGISTRY,
    defaults: DEFAULT_REQUESTS_WIDGETS,
    storageKey: STORAGE_KEYS.REQUESTS_TAB_WIDGETS,
  });

  const boardsByTab: Record<string, FriendsBoard> = {
    friends: toFriendsBoard(friendsBoard),
    requests: toFriendsBoard(requestsBoard),
  };
  const registriesByTab: Record<
    string,
    Record<string, WidgetDefinition<FriendsBoardWidgetType>>
  > = {
    friends: FRIENDS_WIDGET_REGISTRY,
    requests: REQUESTS_WIDGET_REGISTRY,
  };
  const activeBoard = boardsByTab[activeTab] ?? boardsByTab.friends;
  const activeRegistry = registriesByTab[activeTab] ?? registriesByTab.friends;

  // Two-finger pull opens the active tab's widget panel, as on Home/Tracking.
  const widgetBoard = useWidgetBoard<FriendsBoardWidgetType>(
    activeBoard.addWidget,
    { onError: (m) => alert("Can't add widget", m, [{ text: "OK" }]) },
  );

  // Edit mode from one tab must not linger on the next.
  const { closeGallery, setEditMode } = widgetBoard;
  useEffect(() => {
    closeGallery();
    setEditMode(false);
  }, [activeTab, closeGallery, setEditMode]);

  const [friends, setFriends] = useState<Friend[]>([]);
  const [pendingRequests, setPendingRequests] = useState<
    PendingFriendRequest[]
  >([]);
  const [sentRequests, setSentRequests] = useState<SentFriendRequest[]>([]);
  const [trainerRequests, setTrainerRequests] = useState<TrainerRequest[]>([]);

  const searchInputRef = useRef<TextInputInstance>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState<boolean>(false);

  const [sendingRequestTo, setSendingRequestTo] = useState<
    number | string | null
  >(null);

  const [showMyQrModal, setShowMyQrModal] = useState<boolean>(false);
  const [showScanQrModal, setShowScanQrModal] = useState<boolean>(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [qrScanLocked, setQrScanLocked] = useState<boolean>(false);
  const [addingFriendFromQr, setAddingFriendFromQr] = useState<boolean>(false);
  const acceptingFriendIdsRef = useRef<Set<number | string>>(new Set());

  const [grantedPermissions, setGrantedPermissions] = useState<
    GrantedPermission[]
  >([]);
  const [receivedPermissions, setReceivedPermissions] = useState<
    ReceivedPermission[]
  >([]);
  const [permissionLoading, setPermissionLoading] = useState<
    Record<string, boolean>
  >({});

  const [showFriendDetailModal, setShowFriendDetailModal] =
    useState<boolean>(false);
  const [activeFriendTab, setActiveFriendTab] = useState<string>("history");
  const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
  const { available: messagesAvailable, openConversation } = useMessages();
  const friendLoadSeqRef = useRef(0);

  const [friendSessionHistory, setFriendSessionHistory] = useState<
    SessionRecord[]
  >([]);
  const [loadingFriendSessions, setLoadingFriendSessions] =
    useState<boolean>(false);
  const [selectedSession, setSelectedSession] = useState<SessionRecord | null>(
    null,
  );
  const [showSessionDetails, setShowSessionDetails] = useState<boolean>(false);
  const [friendSessionsWithTimings, setFriendSessionsWithTimings] = useState<
    SessionRecord[] | null
  >(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<string | null>(null);

  const [checkingActiveSession, setCheckingActiveSession] =
    useState<boolean>(false);

  const hasOwnActiveSession = !!workoutStartTime && !!currentSessionId;

  const loadFriends = useCallback(async () => {
    const [friendsData, pendingData, sentData, trainerData] = await Promise.all([
      friendsApi.getFriends(),
      friendsApi.getPendingRequests(),
      friendsApi.getSentRequests(),
      trainerApi
        .getReceivedRequests()
        .catch(reportAndReturn([] as TrainerRequest[], { stage: "trainerRequestsReceived" })),
    ]);
    setFriends(friendsData || []);
    setPendingRequests(pendingData || []);
    setSentRequests(sentData || []);
    setTrainerRequests(trainerData);
  }, []);

  const friendSessionStatuses = useFriendSessionStatuses(
    friends,
    subscribeToSocket,
    loadFriends,
  );
  const [inviteTargetId, setInviteTargetId] = useState<number | string | null>(
    null,
  );

  const getGrantedPermission = (
    friendId: FriendId,
    type: PermissionType,
  ): GrantedPermission | undefined =>
    grantedPermissions.find(
      (p) => p.toUserId === friendId && p.permissionType === type,
    );

  const hasReceivedPermission = useCallback(
    (friendId: FriendId, type: PermissionType): boolean => {
      if (friendId === undefined) return false;
      return receivedPermissions.some(
        (p) => p.fromUserId === friendId && p.permissionType === type,
      );
    },
    [receivedPermissions],
  );

  const setPermLoading = (
    friendId: number | string,
    type: PermissionType,
    val: boolean,
  ): void =>
    setPermissionLoading((prev) => ({ ...prev, [`${friendId}:${type}`]: val }));

  const isPermLoading = (
    friendId: FriendId,
    type: PermissionType,
  ): boolean => {
    if (friendId === undefined) return false;
    return !!permissionLoading[`${friendId}:${type}`];
  };

  const confirmGrantPermission = (friend: Friend, type: PermissionType): void => {
    if (type !== "trainer" && type !== "tracking") {
      void handleGrantPermission(friend, type);
      return;
    }
    if (type === "tracking" && !getGrantedPermission(friend.id, "trainer")) {
      alert(
        "Grant Trainer Access first",
        `Tracking Access only goes to your trainer. Make ${friend.username} your trainer, then turn this on.`,
        [{ text: "OK" }],
        "info",
      );
      return;
    }
    const { title, message } =
      type === "trainer"
        ? trainerGrantConfirmation(friend.username)
        : trackingGrantConfirmation(friend.username);
    alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Grant access",
          onPress: () => void handleGrantPermission(friend, type),
        },
      ],
      "warning",
    );
  };

  const handleGrantPermission = async (
    friend: Friend,
    type: PermissionType,
    payload: Record<string, unknown> | null = null,
  ) => {
    setPermLoading(friend.id, type, true);
    try {
      await sharingApi.grantPermission(friend.id, type, payload);
      await loadPermissions();
      return true;
    } catch (e) {
      alertError(userFacingError(e, "Failed to grant permission"));
      return false;
    } finally {
      setPermLoading(friend.id, type, false);
    }
  };

  const handleRevokePermission = async (
    friend: Friend,
    type: PermissionType,
  ) => {
    const perm = getGrantedPermission(friend.id, type);
    if (!perm) return;
    setPermLoading(friend.id, type, true);
    try {
      await sharingApi.revokePermission(perm.id);
      await loadPermissions();
    } catch (e) {
      alertError(userFacingError(e, "Failed to revoke permission"));
    } finally {
      setPermLoading(friend.id, type, false);
    }
  };

  const handleGrantProgramPermission = async (friend: Friend) => {
    if (!workoutData) {
      alert(
        "No program loaded",
        "Load a workout program first before sharing it.",
        [{ text: "OK" }],
        "info",
      );
      return;
    }
    await handleGrantPermission(friend, "program", programPayload(workoutData));
  };

  const handleGrantMachinesPermission = (friend: Friend) =>
    void handleGrantPermission(friend, "machines", sharedMachinesPayload(workoutData));

  const handleUsePlan = (program: ReceivedProgram) => {
    const apply = async () => {
      // A friend wrote this payload, so the server's upload validator checks it
      // before anything is stored on this device.
      try {
        const accepted = (await programApi.saveProgram(
          program.programData as WorkoutData,
        )) as WorkoutData;
        await saveWorkoutData(accepted);
      } catch (e) {
        alertError(userFacingError(e, "Couldn't use that plan"));
        return;
      }
      closeFriendDetail();
      alert(
        "Plan saved",
        "It's now your plan. Edit it any time from the Plan tab.",
        [{ text: "OK" }],
        "success",
      );
    };
    if (!workoutData) {
      void apply();
      return;
    }
    alert(
      "Replace your plan?",
      `Your current plan is replaced by the one from ${program.senderUsername}. Your logged workouts are kept.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Use this plan", style: "destructive", onPress: () => void apply() },
      ],
      "warning",
    );
  };

  const getInviteStatusForFriend = useCallback(
    (friendId: number | string): string => {
      if (isInJointSession) {
        const partnerInSession = jointSession?.participants?.find(
          (p) => p.userId !== user?.id,
        );
        return partnerInSession?.userId === friendId ? "active" : "idle";
      }
      if (inviteTargetId === friendId) return jointInviteStatus;
      return "idle";
    },
    [isInJointSession, jointSession, user, inviteTargetId, jointInviteStatus],
  );

  const handleSendInvite = useCallback(
    async (friend: Friend) => {
      if (!hasOwnActiveSession) {
        alert(
          "Start a workout first",
          "You need to have an active workout session before inviting a friend.",
          [{ text: "OK" }],
          "info",
        );
        return;
      }
      setInviteTargetId(friend.id);
      const ok = await sendJointInvite(String(friend.id));
      if (!ok) {
        setInviteTargetId(null);
        alertError("Could not send the invite. Try again.");
      }
    },
    [hasOwnActiveSession, alert, sendJointInvite, alertError],
  );

  useEffect(() => {
    if (jointInviteStatus === "idle" || jointInviteStatus === "active")
      setInviteTargetId(null);
  }, [jointInviteStatus]);

  const handleAcceptInvite = async () => {
    if (!workoutStartTime) {
      alert(
        "Start your workout first",
        "Accept the invite after you've begun your own workout session.",
        [{ text: "OK" }],
        "info",
      );
      return;
    }
    const ok = await acceptJointInvite();
    if (!ok) alertError("Could not join the session.");
  };

  const handleWatchSession = async (friend: Friend) => {
    if (!friend) return;
    if (isWatching && watchTarget?.friendId === String(friend.id)) {
      alert(
        "Already watching",
        `You're already watching ${friend.username}'s session. Switch to the Workout tab.`,
        [{ text: "OK" }],
        "info",
      );
      return;
    }
    if (isWatching) stopWatching();

    setCheckingActiveSession(true);
    try {
      const activeSession = await sharingApi.getFriendActiveSession(friend.id);
      if (!activeSession) {
        alert(
          "No active session",
          `${friend.username} doesn't have an active workout session right now.`,
          [{ text: "OK" }],
          "info",
        );
        return;
      }
      const { sessionId } = activeSession;
      const ok = await startWatching(
        String(friend.id),
        friend.username,
        sessionId,
      );
      if (ok) {
        alert(
          "Watching",
          `You're now watching ${friend.username}'s workout. Switch to the Workout tab to see it live.`,
          [{ text: "Go to Workout" }],
          "success",
        );
      } else {
        alert(
          "Session ended",
          `${friend.username}'s session may have just ended.`,
          [{ text: "OK" }],
          "info",
        );
      }
    } catch (error) {
      captureException(error, { stage: "loadLiveSession" });
      alertError("Could not load the live session. Try again.");
    } finally {
      setCheckingActiveSession(false);
    }
  };

  useEffect(() => {
    if (user?.id) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the signed-in user changes
  }, [user?.id]);

  const loadPermissions = useCallback(async () => {
    const [granted, received] = await Promise.all([
      sharingApi.getGrantedPermissions().catch(reportAndReturn([] as GrantedPermission[], { stage: "loadPermissions" })),
      sharingApi
        .getReceivedPermissions()
        .catch(reportAndReturn([] as ReceivedPermission[], { stage: "loadPermissions" })),
    ]);
    setGrantedPermissions(granted);
    setReceivedPermissions(received);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    if (await isServerless()) {
      setIsOffline(true);
      setLoading(false);
      return;
    }
    setIsOffline(false);
    try {
      await Promise.all([loadFriends(), loadPermissions()]);
      setLoadFailed(false);
    } catch (error) {
      captureException(error, { stage: "loadFriendsData" });
      setLoadFailed(true);
      if (friends.length > 0) alertError("Failed to load friends data");
    } finally {
      setLoading(false);
    }
  }, [loadFriends, loadPermissions, alertError, friends]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } catch {
      // loadData already reports its own failures.
    } finally {
      setRefreshing(false);
    }
  };

  const hasFriendSharedHistoryWith = useCallback(
    (friendId: FriendId): boolean =>
      !!friendId && hasReceivedPermission(friendId, "history"),
    [hasReceivedPermission],
  );

  const receivedPrograms: ReceivedProgram[] = receivedPermissions
    .filter(
      (p) =>
        p.permissionType === "program" &&
        (p.payload as Record<string, unknown>)?.programData,
    )
    .map((p) => ({
      id: p.id,
      senderId: p.fromUserId,
      senderUsername: p.fromUsername,
      sharedAt: p.createdAt,
      message:
        ((p.payload as Record<string, unknown>)?.message as string) ?? null,
      programData: (p.payload as Record<string, unknown>)
        .programData as ProgramData,
    }));

  const searchSeqRef = useRef(0);
  const handleSearch = useCallback(async () => {
    const seq = ++searchSeqRef.current;
    if (searchQuery.trim().length < MIN_USER_SEARCH_LENGTH) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const results = await friendsApi.searchUsers(searchQuery.trim(), 20);
      if (seq === searchSeqRef.current) setSearchResults(results || []);
    } catch (error) {
      captureException(error, { stage: "searchUsers" });
      if (seq === searchSeqRef.current) alertError("Failed to search users");
    } finally {
      if (seq === searchSeqRef.current) setSearching(false);
    }
  }, [searchQuery, alertError]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.trim().length >= MIN_USER_SEARCH_LENGTH) void handleSearch();
      else {
        searchSeqRef.current++;
        setSearchResults([]);
        setSearching(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [searchQuery, handleSearch]);

  const sendFriendRequest = async (username: string) => {
    if (sendingRequestTo === username) return;
    setSendingRequestTo(username);
    try {
      await friendsApi.sendFriendRequest(username);
      await loadFriends();
      setSearchQuery("");
      setSearchResults([]);
    } catch (error) {
      alertError(userFacingError(error, "Failed to send friend request"));
    } finally {
      setSendingRequestTo(null);
    }
  };

  const openScanQrModal = async () => {
    if (!cameraPermission?.granted) {
      const result = await requestCameraPermission();
      if (!result.granted) {
        alert(
          "Camera access needed",
          "Enable camera access in your device settings to scan a friend's QR code.",
          [{ text: "OK" }],
          "error",
        );
        return;
      }
    }
    setQrScanLocked(false);
    setShowScanQrModal(true);
  };

  const handleQrScanned = async (result: BarcodeScanningResult) => {
    if (qrScanLocked) return;
    setQrScanLocked(true);

    const payload = parseFriendQrPayload(result.data);
    if (!payload) {
      alert(
        "Invalid code",
        "That doesn't look like a friend QR code from this app.",
        [{ text: "OK", onPress: () => setQrScanLocked(false) }],
        "error",
      );
      return;
    }

    if (payload.username === user?.username || payload.id === user?.id) {
      alert(
        "That's you!",
        "You can't add yourself as a friend.",
        [{ text: "OK", onPress: () => setQrScanLocked(false) }],
        "error",
      );
      return;
    }

    const isFriend = friends.some(
      (f) => f.id === payload.id || f.username === payload.username,
    );
    if (isFriend) {
      alert(
        "Already friends",
        `You and ${payload.username} are already friends.`,
        [{ text: "OK", onPress: () => setShowScanQrModal(false) }],
        "info",
      );
      return;
    }

    setAddingFriendFromQr(true);
    try {
      await friendsApi.sendFriendRequest(payload.username);
      await loadFriends();
      setShowScanQrModal(false);
      alert(
        "Request sent",
        `Friend request sent to ${payload.username}.`,
        [{ text: "OK" }],
        "success",
      );
    } catch (error) {
      alertError(userFacingError(error, "Failed to send friend request"), () =>
        setQrScanLocked(false),
      );
    } finally {
      setAddingFriendFromQr(false);
    }
  };

  const acceptFriendRequest = async (friendshipId: number | string) => {
    if (acceptingFriendIdsRef.current.has(friendshipId)) return;
    acceptingFriendIdsRef.current.add(friendshipId);
    try {
      await friendsApi.acceptFriendRequest(friendshipId);
      await loadFriends();
    } catch (error) {
      alertError(userFacingError(error, "Failed to accept friend request"));
    } finally {
      acceptingFriendIdsRef.current.delete(friendshipId);
    }
  };

  const isMyTrainer = (userId: string): boolean =>
    grantedPermissions.some(
      (p) => String(p.toUserId) === userId && p.permissionType === "trainer",
    );

  const acceptTrainerRequest = (request: TrainerRequest): void => {
    const trainer = trainerGrantConfirmation(request.fromUsername);
    const accept = (includeTracking: boolean) =>
      void (async () => {
        try {
          await trainerApi.acceptRequest(request.id, includeTracking);
          trackFeature("trainer", "request_accepted");
          await Promise.all([loadFriends(), loadPermissions()]);
        } catch (error) {
          alertError(userFacingError(error, "Failed to accept trainer request"));
        }
      })();
    if (isMyTrainer(request.fromUserId)) {
      const tracking = trackingGrantConfirmation(request.fromUsername);
      alert(
        tracking.title,
        tracking.message,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Share tracking", onPress: () => accept(true) },
        ],
        "warning",
      );
      return;
    }
    if (!request.includeTracking) {
      alert(
        trainer.title,
        trainer.message,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Accept", onPress: () => accept(false) },
        ],
        "warning",
      );
      return;
    }
    const tracking = trackingGrantConfirmation(request.fromUsername);
    alert(
      trainer.title,
      `${trainer.message}\n\n${request.fromUsername} also asked for Tracking Access. ${tracking.message}`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Workouts only", onPress: () => accept(false) },
        { text: "Include tracking", onPress: () => accept(true) },
      ],
      "warning",
    );
  };

  const declineTrainerRequest = (request: TrainerRequest): void =>
    confirmDestructive(
      "Decline request",
      `Decline ${request.fromUsername}'s trainer request?`,
      "Decline",
      async () => {
        await trainerApi.rejectRequest(request.id);
        await loadFriends();
      },
      "Failed",
    );

  const rejectFriendRequest = (
    friendshipId: number | string,
    username: string,
  ): void =>
    confirmDestructive(
      "Reject request",
      `Reject friend request from ${username}?`,
      "Reject",
      async () => {
        await friendsApi.rejectFriendRequest(friendshipId);
        await loadFriends();
      },
      "Failed",
    );

  const cancelSentRequest = (
    friendshipId: number | string,
    username: string,
  ): void =>
    confirmDestructive(
      "Cancel request",
      `Cancel your friend request to ${username}?`,
      "Cancel request",
      async () => {
        await friendsApi.rejectFriendRequest(friendshipId);
        await loadFriends();
      },
      "Failed to cancel request",
    );

  const stopTrainingFriend = (friend: UserRef): void => {
    if (getActiveTrainee()?.userId === String(friend.id)) {
      setActiveTrainee(null);
    }
  };

  const handleRemoveFriend = (friend: Friend): void => {
    confirmDestructive(
      "Remove friend",
      `Remove ${friend.username} from your friends list?`,
      "Remove",
      async () => {
        await friendsApi.removeFriend(friend.id);
        stopTrainingFriend(friend);
        closeFriendDetail();
        await loadFriends();
      },
      "Failed",
    );
  };

  const handleBlockFriend = (friend: UserRef): void => {
    confirmDestructive(
      "Block user",
      `Block ${friend.username}? They will be removed from your friends, ` +
        `everything you share with each other stops, and neither of you can ` +
        `send the other a friend request until you unblock them.`,
      "Block",
      async () => {
        await friendsApi.blockUser(friend.id);
        stopTrainingFriend(friend);
        closeFriendDetail();
        await loadFriends();
        alert(
          "Blocked",
          `${friend.username} has been blocked. You can unblock them in Settings.`,
          [{ text: "OK" }],
          "success",
        );
      },
      "Failed to block user",
    );
  };

  const handleReportFriend = (friend: UserRef) => {
    setShowFriendDetailModal(false);
    setReportTarget(friend);
  };

  const showUserSafetyActions = (target: UserRef): void =>
    alert(
      target.username,
      "Report this account to the server's operator, or block it so it can't contact you.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Report", onPress: () => handleReportFriend(target) },
        {
          text: "Block",
          style: "destructive",
          onPress: () => handleBlockFriend(target),
        },
      ],
      "info",
    );

  const loadFriendData = useCallback(
    async (friend: Friend) => {
      const seq = ++friendLoadSeqRef.current;
      const sharesHistory = hasFriendSharedHistoryWith(friend.id);
      setShowFriendDetailModal(true);
      setActiveFriendTab(sharesHistory ? "history" : "actions");
      if (!sharesHistory) {
        setFriendSessionHistory([]);
        setFriendSessionsWithTimings(null);
        return;
      }
      setLoadingFriendSessions(true);
      setFriendSessionsWithTimings(null);
      try {
        const sessions = await sharingApi.getFriendSessions(friend.id, 60);
        if (seq !== friendLoadSeqRef.current) return;
        setFriendSessionHistory((sessions || []) as SessionRecord[]);
      } catch (error) {
        captureException(error, { stage: "loadFriendHistory" });
        if (seq !== friendLoadSeqRef.current) return;
        alertError("Failed to load friend's workout history");
        setFriendSessionHistory([]);
      } finally {
        if (seq === friendLoadSeqRef.current) setLoadingFriendSessions(false);
      }
    },
    [hasFriendSharedHistoryWith, alertError],
  );

  const loadFriendAnalytics = async (
    friend: Friend,
    sessions: SessionRecord[],
  ) => {
    if (!friend || !sessions.length) return;
    const seq = friendLoadSeqRef.current;
    setLoadingAnalytics(true);
    try {
      const detailed = await sharingApi
        .getFriendSessionsWithTimings(friend.id, sessions.length)
        .catch(reportAndReturn([], { stage: "friendSessionTimings" }));
      if (seq === friendLoadSeqRef.current)
        setFriendSessionsWithTimings(detailed as SessionRecord[]);
    } catch (error) {
      captureException(error, { stage: "friendAnalytics" });
    } finally {
      setLoadingAnalytics(false);
    }
  };

  useEffect(() => {
    if (
      activeFriendTab === "analytics" &&
      selectedFriend &&
      friendSessionHistory.length > 0 &&
      friendSessionsWithTimings === null &&
      !loadingAnalytics
    )
      loadFriendAnalytics(selectedFriend, friendSessionHistory);
  }, [
    activeFriendTab,
    selectedFriend,
    friendSessionHistory,
    friendSessionsWithTimings,
    loadingAnalytics,
  ]);

  const getSessionsForDate = (date: Date): SessionRecord[] => {
    const t = toDateString(date);
    return friendSessionHistory.filter(
      (s) => s.startTime != null && toDateString(s.startTime) === t,
    );
  };
  const hasSessionOnDate = (date: Date): boolean =>
    getSessionsForDate(date).length > 0;
  const handleDatePress = (date: Date) => {
    const s = getSessionsForDate(date);
    if (s.length === 1) handleSessionPress(s[0], selectedFriend);
    else if (s.length > 1) setSelectedDate(date);
  };

  const handleSessionPress = async (
    session: SessionRecord,
    friend: Friend | null = selectedFriend,
  ) => {
    if (!friend) {
      alertError("Friend context lost.");
      return;
    }
    try {
      const details = await loadFriendSessionDetails(friend.id, session.id);
      setSelectedSession(details);
      setSelectedDate(null);
      setShowSessionDetails(true);
    } catch (error) {
      captureException(error, { stage: "loadFriendSessionDetails" });
      alertError("Failed to load session details");
    }
  };

  const closeSessionDetails = (): void => {
    setShowSessionDetails(false);
    setSelectedSession(null);
  };

  const closeFriendDetail = (): void => {
    friendLoadSeqRef.current++;
    setShowFriendDetailModal(false);
    setSelectedFriend(null);
    setFriendSessionHistory([]);
    setFriendSessionsWithTimings(null);
    setSelectedDate(null);
    setSelectedProgram(null);
  };

  const handleLockedFriendTab = (tabKey: string): void => {
    const LOCK_MESSAGE_BY_TAB: Record<string, string> = {
      history: `${selectedFriend?.username} hasn't granted you History access yet.`,
      analytics: `Analytics needs both History and Analytics access from ${selectedFriend?.username}.`,
      program: `${selectedFriend?.username} hasn't shared a program with you yet.`,
      live: `${selectedFriend?.username} hasn't granted you Watch Session permission yet.`,
    };
    const msg =
      LOCK_MESSAGE_BY_TAB[tabKey] ??
      `${selectedFriend?.username} hasn't granted you analytics access yet.`;
    alert("Not available", msg, [{ text: "OK" }], "lock");
  };

  const inviteForBanner: { fromUsername: string } | null = pendingJointInvite
    ? {
        fromUsername:
          typeof pendingJointInvite.fromUsername === "string"
            ? pendingJointInvite.fromUsername
            : "",
      }
    : null;

  const handleSelectFriend = useCallback(
    (friend: Friend) => {
      setSelectedFriend(friend);
      void loadFriendData(friend);
    },
    [loadFriendData],
  );

  const handleFindFriends = useCallback(
    () => searchInputRef.current?.focus(),
    [],
  );

  const handleRetryLoad = useCallback(() => void loadData(), [loadData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer} edges={["top"]}>
        <ActivityIndicator size='large' color={colors.accent} />
        <Text style={styles.loadingText}>Loading friends...</Text>
      </SafeAreaView>
    );
  }

  if (isOffline) {
    return (
      <SafeAreaView style={styles.loadingContainer} edges={["top"]}>
        <Text style={styles.loadingText}>
          Friends require an internet connection. Switch to Server Mode in
          Settings to use this feature.
        </Text>
      </SafeAreaView>
    );
  }

  // Typed loosely because it serves all three differently-typed boards.
  const renderWidgetContent = (
    instance: WidgetInstance<string>,
  ): React.ReactNode => {
    switch (instance.type) {
      case "friends_list":
        return (
          <FriendsListWidget
            friends={friends}
            friendSessionStatuses={friendSessionStatuses}
            hasOwnActiveSession={hasOwnActiveSession}
            getInviteStatusForFriend={getInviteStatusForFriend}
            isWatching={isWatching}
            watchTarget={watchTarget}
            onSelectFriend={handleSelectFriend}
            onFindFriends={handleFindFriends}
            onSendInvite={handleSendInvite}
            styles={styles}
            colors={colors}
            loadFailed={loadFailed}
            onRetry={handleRetryLoad}
          />
        );

      case "requests_pending":
        return (
          <RequestsPendingWidget
            pendingRequests={pendingRequests}
            trainerRequests={trainerRequests}
            styles={styles}
            onAccept={acceptFriendRequest}
            onReject={rejectFriendRequest}
            onAcceptTrainer={acceptTrainerRequest}
            onDeclineTrainer={declineTrainerRequest}
            isMyTrainer={isMyTrainer}
            onMoreActions={showUserSafetyActions}
          />
        );

      case "requests_sent":
        return (
          <RequestsSentWidget
            sentRequests={sentRequests}
            styles={styles}
            onCancel={cancelSentRequest}
          />
        );

      case "friends_search":
        return (
          <SearchUsersWidget
            inputRef={searchInputRef}
            onScanQr={openScanQrModal}
            styles={styles}
            colors={colors}
            searchQuery={searchQuery}
            onChangeQuery={setSearchQuery}
            searching={searching}
            searchResults={searchResults}
            friends={friends}
            sentRequests={sentRequests}
            pendingRequests={pendingRequests}
            currentUserId={user?.id}
            onGoToRequests={() => setActiveTab("requests")}
            onAddFriend={sendFriendRequest}
            sendingRequestTo={sendingRequestTo}
            onMoreActions={showUserSafetyActions}
          />
        );

      default:
        return <Text style={styles.emptyTextSmall}>Coming soon</Text>;
    }
  };

  const renderModals = (): React.JSX.Element => (
    <>
      <ModalSheet
        visible={showFriendDetailModal}
        fullHeight={true}
        showCancelButton={false}
        showConfirmButton={false}
        onClose={closeFriendDetail}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              accessibilityRole='button'
              style={styles.backButton}
              onPress={closeFriendDetail}
            >
              <Icon name='chevronLeft' color={colors.accent} />
              <Text style={styles.backButtonText}>Back</Text>
            </TouchableOpacity>
            <Text style={styles.modalHeaderTitle}>
              {selectedFriend?.username || ""}
            </Text>
            {messagesAvailable ? (
            <TouchableOpacity
              style={[styles.backButton, styles.messageButton]}
              onPress={() => {
                if (!selectedFriend) return;
                const peer = { userUuid: String(selectedFriend.id), username: selectedFriend.username };
                closeFriendDetail();
                openConversation(peer);
              }}
              accessibilityRole='button'
              accessibilityLabel={`Message ${selectedFriend?.username ?? ""}`}
            >
              <Text style={styles.backButtonText}>Message</Text>
            </TouchableOpacity>
            ) : (
              <View style={styles.backButton} />
            )}
          </View>

          <FriendTabsBar
            selectedFriend={selectedFriend}
            activeFriendTab={activeFriendTab}
            receivedPrograms={receivedPrograms}
            hasReceivedPermission={hasReceivedPermission}
            onSelectTab={setActiveFriendTab}
            onLockedTab={handleLockedFriendTab}
            showSchedule={selectedFriend != null && isMyTrainer(String(selectedFriend.id))}
          />

          {activeFriendTab === "history" &&
            (hasFriendSharedHistoryWith(selectedFriend?.id) ? (
              <ScrollView style={styles.modalScroll}>
                <View style={styles.friendDetailContent}>
                  <Text style={styles.sectionTitle}>Workout history</Text>
                  {loadingFriendSessions ? (
                    <View style={styles.calendarLoading}>
                      <ActivityIndicator size='large' color={colors.accent} />
                    </View>
                  ) : (
                    <>
                      <Text style={styles.calendarHint}>
                        Tap a date to view workout details
                      </Text>
                      <UniversalCalendar
                        hasDataOnDate={hasSessionOnDate}
                        onDatePress={handleDatePress}
                        initialView='month'
                        dotColor={colors.success}
                        legendText='Workout day'
                      />
                    </>
                  )}
                </View>
              </ScrollView>
            ) : (
              <EmptyState
                title='Not shared yet'
                text={`${selectedFriend?.username ?? ""} hasn't granted you history access.`}
                style={styles.emptyState}
              />
            ))}

          {activeFriendTab === "analytics" &&
            (loadingAnalytics ? (
              <View style={styles.analyticsLoading}>
                <ActivityIndicator size='large' color={colors.accent} />
                <Text style={styles.analyticsLoadingText}>
                  Loading exercise data...
                </Text>
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                <ExerciseAnalytics
                  sessions={
                    (friendSessionsWithTimings ?? []) as Parameters<
                      typeof ExerciseAnalytics
                    >[0]["sessions"]
                  }
                  workoutData={null}
                  selectedSplit={null}
                  title={`${selectedFriend?.username}'s analytics`}
                  completedDays={{}}
                  currentBodyWeight={null}
                />
              </View>
            ))}

          {activeFriendTab === "program" && (
            <FriendProgramTab
              selectedFriend={selectedFriend}
              receivedPrograms={receivedPrograms}
              selectedProgram={selectedProgram}
              setSelectedProgram={setSelectedProgram}
              onUsePlan={handleUsePlan}
              styles={styles}
            />
          )}

          {activeFriendTab === "live" && selectedFriend && (
            <LiveSessionTab
              friend={{ ...selectedFriend, id: String(selectedFriend.id) }}
              isVisible={showFriendDetailModal}
              receivedPrograms={receivedPrograms.map((p) => ({
                ...p,
                senderId: String(p.senderId),
              }))}
              subscribeToSocket={subscribeToSocket}
            />
          )}

          {activeFriendTab === "schedule" && selectedFriend && (
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <ScheduleWidget trainerUuid={String(selectedFriend.id)} />
            </ScrollView>
          )}

          {activeFriendTab === "actions" && (
            <FriendActionsTab
              selectedFriend={selectedFriend}
              styles={styles}
              colors={colors}
              workoutData={workoutData}
              getGrantedPermission={getGrantedPermission}
              isPermLoading={isPermLoading}
              hasReceivedPermission={hasReceivedPermission}
              onGrantPermission={confirmGrantPermission}
              onRevokePermission={handleRevokePermission}
              onGrantProgramPermission={handleGrantProgramPermission}
              onGrantMachinesPermission={handleGrantMachinesPermission}
              friendSessionStatuses={friendSessionStatuses}
              checkingActiveSession={checkingActiveSession}
              onWatchSession={handleWatchSession}
              hasOwnActiveSession={hasOwnActiveSession}
              getInviteStatusForFriend={getInviteStatusForFriend}
              onSendInvite={handleSendInvite}
              onRemoveFriend={handleRemoveFriend}
              onBlockFriend={handleBlockFriend}
              onReportFriend={handleReportFriend}
              onLeaveJointSession={confirmLeaveJointSession}
            />
          )}
        </SafeAreaView>
      </ModalSheet>

      <ModalSheet
        visible={selectedDate !== null}
        onClose={() => setSelectedDate(null)}
        title={
          selectedDate
            ? formatDate(selectedDate, {
                weekday: "short",
                month: "short",
                day: "numeric",
              })
            : ""
        }
        showCancelButton={false}
        showConfirmButton={false}
        scrollable={true}
      >
        {selectedDate &&
          getSessionsForDate(selectedDate).map((session, i, sessions) => (
            <Row
              key={String(session.id)}
              title={[dayLabel(session.dayNumber), sessionTitle(session)]
                .filter(Boolean)
                .join(", ")}
              meta={[
                formatClockTime(session.startTime ?? ""),
                session.totalDuration
                  ? formatTime(session.totalDuration, "N/A")
                  : "",
                `${session.completedSets} sets`,
              ]
                .filter(Boolean)
                .join(", ")}
              last={i === sessions.length - 1}
              onPress={() => handleSessionPress(session, selectedFriend)}
              right={<Icon name='chevronRight' color={colors.textMuted} />}
            />
          ))}
      </ModalSheet>

      <SessionDetailsSheet
        session={selectedSession}
        visible={showSessionDetails}
        onClose={closeSessionDetails}
      />

      <ModalSheet
        visible={showMyQrModal}
        onClose={() => setShowMyQrModal(false)}
        title='My QR code'
        showCancelButton={false}
        showConfirmButton={false}
      >
        <View style={styles.qrModalContent}>
          <Text style={styles.qrModalHint}>
            Have a friend scan this with their camera to send you a friend
            request.
          </Text>
          <View style={styles.qrCodeWrapper}>
            {user?.username ? (
              <QRCode
                value={buildFriendQrPayload(user.id, user.username)}
                size={220}
                color='#000000'
                backgroundColor='#FFFFFF'
              />
            ) : (
              <ActivityIndicator size='large' color={colors.accent} />
            )}
          </View>
          {!!user?.username && (
            <Text style={styles.qrModalUsername}>{user.username}</Text>
          )}
        </View>
      </ModalSheet>

      <ModalSheet
        visible={showScanQrModal}
        onClose={() => setShowScanQrModal(false)}
        title="Scan friend's QR code"
        showCancelButton={false}
        showConfirmButton={false}
        fullHeight={true}
      >
        <View style={styles.qrScannerContainer}>
          {cameraPermission?.granted ? (
            <>
              <CameraView
                style={styles.qrCameraView}
                facing='back'
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={qrScanLocked ? undefined : handleQrScanned}
              />
              <View style={styles.qrScanFrame} pointerEvents='none' />
              <Text style={styles.qrScannerHint}>
                Point your camera at your friend's QR code
              </Text>
              {addingFriendFromQr && (
                <View style={styles.qrScannerLoading}>
                  <ActivityIndicator size='large' color='#fff' />
                </View>
              )}
            </>
          ) : (
            <Text style={styles.qrScannerHint}>
              Camera access is needed to scan QR codes. You can enable it in
              your device settings.
            </Text>
          )}
        </View>
        <Button
          full
          label='Show my code'
          onPress={() => {
            setShowScanQrModal(false);
            setShowMyQrModal(true);
          }}
        />
      </ModalSheet>

      <ReportUserSheet
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onResult={(title, message, ok) =>
          alert(title, message, [{ text: "OK" }], ok ? "success" : "error")
        }
      />
    </>
  );

  return (
    <SafeAreaView
      style={embedWidget ? undefined : { flex: 1 }}
      edges={embedWidget ? [] : ["top"]}
      {...(embedWidget ? {} : widgetBoard.panHandlers)}
    >
      {embedWidget && renderWidgetContent(embedInstance(embedWidget))}
      {!embedWidget && (
        <>
          {widgetBoard.isPulling && (
            <WidgetPullHint armed={widgetBoard.pullArmed} />
          )}
          <InviteBanner
            invite={inviteForBanner}
            onAccept={handleAcceptInvite}
            onDecline={declineJointInvite}
          />

          {isInJointSession && (
            <View style={styles.sessionStatus}>
              <View style={styles.liveIndicator} />
              <Text style={styles.sessionStatusText}>Joint session active</Text>
              <TouchableOpacity
                onPress={confirmLeaveJointSession}
                hitSlop={14}
                accessibilityRole='button'
                accessibilityLabel='Leave joint session'
              >
                <Text style={styles.textActionDanger}>Leave</Text>
              </TouchableOpacity>
            </View>
          )}

          {isWatching && (
            <View style={styles.sessionStatus}>
              <View style={[styles.liveIndicator, { backgroundColor: colors.info }]} />
              <Text style={styles.sessionStatusText}>
                Watching {watchTarget?.friendUsername}
              </Text>
              <TouchableOpacity
                onPress={stopWatching}
                hitSlop={14}
                accessibilityRole='button'
                accessibilityLabel={`Stop watching ${watchTarget?.friendUsername ?? "session"}`}
              >
                <Text style={styles.textActionDanger}>Stop</Text>
              </TouchableOpacity>
            </View>
          )}

          <ScrollView
            style={styles.container}
            scrollEnabled={!widgetBoard.isPulling}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[colors.accent]}
                tintColor={colors.accent}
              />
            }
          >
            <View style={styles.content}>
              <ScreenTitle title='Friends' />

              <View style={styles.tabsRow}>
                <ScrollTabBar
                  tabs={FRIENDS_TABS}
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  badges={{ requests: pendingRequests.length + trainerRequests.length }}
                  storageKey='friendsScreen_tabConfig'
                  style={styles.tabsBar}
                />
                <InboxButton />
              </View>

              {activeBoard.isLoaded && activeBoard.widgets.length > 0 && (
                <WidgetEditHeader
                  editMode={widgetBoard.editMode}
                  onDone={() => widgetBoard.setEditMode(false)}
                />
              )}

              {activeBoard.isLoaded && activeBoard.widgets.length === 0 && (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyText}>
                    No widgets on this tab yet
                  </Text>
                  <Button label='Add a widget' onPress={widgetBoard.openGallery} />
                </View>
              )}

              <WidgetsPanel
                key={activeTab}
                widgets={activeBoard.widgets}
                editMode={widgetBoard.editMode}
                onCycleSize={activeBoard.cycleWidgetSize}
                onRemove={activeBoard.removeWidget}
                onReorder={activeBoard.reorderWidgets}
                onCustomize={activeBoard.customizeWidget}
                renderContent={renderWidgetContent}
                registry={activeRegistry}
              />

              {activeBoard.isLoaded && activeBoard.widgets.length > 0 && (
                <WidgetEditButton onPress={widgetBoard.openGallery} />
              )}
            </View>
          </ScrollView>

          <WidgetGallery
            visible={widgetBoard.galleryVisible}
            onClose={widgetBoard.closeGallery}
            availableWidgets={activeBoard.availableToAdd}
            onAddWidget={widgetBoard.add}
            hasPlacedWidgets={activeBoard.widgets.length > 0}
            onEditWidgets={widgetBoard.editWidgets}
          />
        </>
      )}

      {renderModals()}

      {AlertComponent}
    </SafeAreaView>
  );
}

export const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: SCREEN_PADDING,
    loadingContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: colors.background,
    },
    loadingText: { marginTop: 12, color: colors.textSecondary, fontSize: 16 },
    tabsRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 },
    tabsBar: { flexGrow: 1, flexBasis: 0, marginBottom: 0 },
    emptyState: { padding: 24, alignItems: "center" },
    emptyText: { fontSize: 16, color: colors.textMuted, marginBottom: 16 },
    emptyTextSmall: {
      fontSize: 14,
      color: colors.textMuted,
      paddingVertical: 8,
    },
    sessionStatus: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 16,
      backgroundColor: colors.background,
    },
    sessionStatusText: { flex: 1, fontSize: 14, color: colors.textPrimary },
    liveIndicator: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.success,
    },
    textAction: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "flex-end" },
    textActionDanger: { fontSize: 14, fontWeight: "600", color: colors.error },
    sectionTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: 8,
    },
    subsectionTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: 4,
    },
    friendListBounded: { maxHeight: 480 },
    personRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 12,
      minHeight: 68,
      paddingVertical: 12,
    },
    rowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    friendInfo: { flexDirection: "row", alignItems: "center", flex: 1 },
    friendDetails: { marginLeft: 12, flex: 1 },
    friendName: { fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    friendMeta: { fontSize: 14, color: colors.textMuted },
    rowActions: { flexDirection: "row", alignItems: "center", gap: 16 },
    searchBarRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 8,
    },
    searchContainer: { position: "relative", flex: 1 },
    searchInput: {
      minHeight: 48,
      backgroundColor: colors.inputBackground,
      borderRadius: 10,
      padding: 12,
      fontSize: 16,
      color: colors.textPrimary,
    },
    searchLoader: { position: "absolute", right: 12, top: 14 },
    scanButton: {
      width: 48,
      height: 48,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.inputBackground,
    },
    modalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 4,
    },
    backButton: {
      width: 80,
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    messageButton: { justifyContent: "flex-end" },
    backButtonText: { fontSize: 16, color: colors.accent, fontWeight: "600" },
    modalHeaderTitle: {
      flexShrink: 1,
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    modalScroll: { flex: 1, backgroundColor: colors.background },
    friendDetailContent: { paddingHorizontal: 16, paddingBottom: 40 },
    calendarHint: {
      fontSize: 14,
      color: colors.textSecondary,
      marginBottom: 16,
    },
    calendarLoading: { paddingVertical: 40, alignItems: "center" },
    analyticsLoading: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      gap: 16,
    },
    analyticsLoadingText: { fontSize: 16, color: colors.textSecondary },
    actionsTabContent: { paddingHorizontal: 16, paddingBottom: 48 },
    actionsTabSectionTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
      marginTop: 24,
      marginBottom: 8,
    },
    actionsTabSectionHint: {
      fontSize: 14,
      color: colors.textMuted,
      lineHeight: 20,
      marginBottom: 12,
    },
    permissionGroupLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
      marginTop: 12,
      marginBottom: 8,
    },
    group: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingHorizontal: 16,
    },
    actionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 44,
      paddingVertical: 12,
    },
    actionRowText: { flex: 1 },
    actionRowTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: 2,
    },
    actionRowSub: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
    peopleSelectorScroll: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
    programViewHeader: { gap: 4, marginBottom: 24 },
    programViewTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    programViewMeta: { fontSize: 14, color: colors.textSecondary },
    programViewShared: {
      fontSize: 14,
      color: colors.textMuted,
      marginBottom: 12,
    },
    programDayCard: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      padding: 16,
      marginBottom: 12,
    },
    programDayHeader: { marginBottom: 4 },
    programDayNumber: { fontSize: 14, color: colors.textMuted },
    programDayTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    programExerciseRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.separator,
    },
    programExerciseLeft: { flex: 1 },
    programExerciseName: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    programExerciseSets: { fontSize: 14, color: colors.textMuted },
    programSetsRow: { flexDirection: "row", gap: 16 },
    programSetsBadge: { alignItems: "center" },
    programSetsBadgeText: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    programSetsBadgeLabel: { fontSize: 12, color: colors.textMuted },
    qrModalContent: { alignItems: "center", paddingVertical: 16 },
    qrModalHint: {
      fontSize: 14,
      color: colors.textMuted,
      lineHeight: 20,
      marginBottom: 24,
    },
    qrCodeWrapper: {
      // Scanners need dark modules on a light quiet zone, whatever the theme.
      backgroundColor: "#FFFFFF",
      padding: 20,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 260,
      minWidth: 260,
    },
    qrModalUsername: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginTop: 16,
    },
    qrScannerContainer: {
      flex: 1,
      minHeight: 420,
      marginBottom: 12,
      backgroundColor: "#000",
      borderRadius: 14,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    qrCameraView: { ...StyleSheet.absoluteFill },
    qrScanFrame: {
      width: 220,
      height: 220,
      borderWidth: 3,
      borderColor: "rgba(255,255,255,0.85)",
      borderRadius: 14,
      backgroundColor: "transparent",
    },
    qrScannerHint: {
      position: "absolute",
      bottom: 24,
      left: 24,
      right: 24,
      textAlign: "center",
      color: "#fff",
      fontSize: 14,
      fontWeight: "600",
    },
    qrScannerLoading: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.overlay,
      alignItems: "center",
      justifyContent: "center",
    },
  });
