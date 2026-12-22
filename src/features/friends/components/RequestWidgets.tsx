import React from "react";
import { View } from "react-native";
import { Text } from "@shared/components/Text";
import { IconButton } from "@shared/components/ui";
import { formatDate } from "@utils/format";
import type { PendingFriendRequest, SentFriendRequest } from "../services";
import type { UserRef } from "../types";
import type { TrainerRequest } from "@features/trainer/services";
import type { makeStyles } from "../FriendsScreen";
import { Avatar } from "@shared/components/Avatar";

interface RequestsPendingWidgetProps {
  readonly pendingRequests: PendingFriendRequest[];
  readonly trainerRequests: TrainerRequest[];
  readonly styles: ReturnType<typeof makeStyles>;
  readonly onAccept: (friendshipId: number | string) => void;
  readonly onReject: (friendshipId: number | string, username: string) => void;
  readonly onAcceptTrainer: (request: TrainerRequest) => void;
  readonly onDeclineTrainer: (request: TrainerRequest) => void;
  /** True when the sender already has Trainer Access, so their request only asks for tracking. */
  readonly isMyTrainer: (userId: string) => boolean;
  readonly onMoreActions: (user: UserRef) => void;
}

export function RequestsPendingWidget({
  pendingRequests,
  trainerRequests,
  styles,
  onAccept,
  onReject,
  onAcceptTrainer,
  onDeclineTrainer,
  isMyTrainer,
  onMoreActions,
}: RequestsPendingWidgetProps): React.JSX.Element {
  return (
    <View>
      <Text style={styles.subsectionTitle}>
        Pending requests ({pendingRequests.length + trainerRequests.length})
      </Text>
      {trainerRequests.map((request, i) => (
        <View key={`trainer-${request.id}`}
          style={[
            styles.personRow,
            (i < trainerRequests.length - 1 || pendingRequests.length > 0) &&
              styles.rowDivider,
          ]}
        >
          <View style={styles.friendInfo}>
            <Avatar name={request.fromUsername} size={44} />
            <View style={styles.friendDetails}>
              <Text style={styles.friendName}>
                {isMyTrainer(request.fromUserId)
                  ? `${request.fromUsername} asks for Tracking Access`
                  : `${request.fromUsername} wants to be your trainer`}
              </Text>
              <Text style={styles.friendMeta}>
                Sent {formatDate(request.createdAt)}
              </Text>
            </View>
          </View>
          <View style={styles.rowActions}>
            <IconButton
              icon='check'
              label={`Accept trainer request from ${request.fromUsername}`}
              onPress={() => onAcceptTrainer(request)}
            />
            <IconButton
              icon='close'
              label={`Decline trainer request from ${request.fromUsername}`}
              onPress={() => onDeclineTrainer(request)}
            />
          </View>
        </View>
      ))}
      {pendingRequests.length === 0 && trainerRequests.length === 0 ? (
        <Text style={styles.emptyTextSmall}>No pending friend requests</Text>
      ) : (
        <View>
          {pendingRequests.map((request, i) => (
            <View key={String(request.id)}
              style={[
                styles.personRow,
                i < pendingRequests.length - 1 && styles.rowDivider,
              ]}
            >
              <View style={styles.friendInfo}>
                <Avatar name={request.senderUsername} size={44} />
                <View style={styles.friendDetails}>
                  <Text style={styles.friendName}>
                    {request.senderUsername}
                  </Text>
                  <Text style={styles.friendMeta}>
                    Sent {formatDate(request.createdAt)}
                  </Text>
                </View>
              </View>
              <View style={styles.rowActions}>
                <IconButton
                  icon='check'
                  label={`Accept friend request from ${request.senderUsername}`}
                  onPress={() => onAccept(request.id)}
                />
                <IconButton
                  icon='close'
                  label={`Reject friend request from ${request.senderUsername}`}
                  onPress={() => onReject(request.id, request.senderUsername)}
                />
                <IconButton
                  icon='more'
                  label={`Report or block ${request.senderUsername}`}
                  onPress={() =>
                    onMoreActions({
                      id: request.senderId,
                      username: request.senderUsername,
                    })
                  }
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

interface RequestsSentWidgetProps {
  readonly sentRequests: SentFriendRequest[];
  readonly styles: ReturnType<typeof makeStyles>;
  readonly onCancel: (friendshipId: number | string, username: string) => void;
}

export function RequestsSentWidget({
  sentRequests,
  styles,
  onCancel,
}: RequestsSentWidgetProps): React.JSX.Element {
  return (
    <View>
      <Text style={styles.subsectionTitle}>
        Sent requests ({sentRequests.length})
      </Text>
      {sentRequests.length === 0 ? (
        <Text style={styles.emptyTextSmall}>No sent friend requests</Text>
      ) : (
        <View>
          {sentRequests.map((request, i) => (
            <View key={String(request.id)}
              style={[
                styles.personRow,
                i < sentRequests.length - 1 && styles.rowDivider,
              ]}
            >
              <View style={styles.friendInfo}>
                <Avatar name={request.receiverUsername} size={44} />
                <View style={styles.friendDetails}>
                  <Text style={styles.friendName}>
                    {request.receiverUsername}
                  </Text>
                  <Text style={styles.friendMeta}>
                    Sent {formatDate(request.createdAt)}
                  </Text>
                </View>
              </View>
              <View style={styles.rowActions}>
                <Text style={styles.friendMeta}>Pending</Text>
                <IconButton
                  icon='close'
                  label={`Cancel friend request to ${request.receiverUsername}`}
                  onPress={() => onCancel(request.id, request.receiverUsername)}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
