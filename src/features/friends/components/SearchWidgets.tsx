import React from "react";
import { View, TouchableOpacity, ActivityIndicator, type TextInputInstance } from "react-native";
import { Text, TextInput } from "@shared/components/Text";
import { Icon } from "@shared/components/Icon";
import { Button, IconButton } from "@shared/components/ui";
import type { ThemeColors } from "@shared/context/ThemeContext";
import type {
  Friend,
  PendingFriendRequest,
  SentFriendRequest,
} from "../services";
import type { UserSearchResult, UserRef } from "../types";
import type { makeStyles } from "../FriendsScreen";
import { Avatar } from "@shared/components/Avatar";
import { MIN_USER_SEARCH_LENGTH } from "../utils";

interface SearchUsersWidgetProps {
  readonly styles: ReturnType<typeof makeStyles>;
  readonly colors: ThemeColors;
  readonly searchQuery: string;
  readonly onChangeQuery: (text: string) => void;
  readonly searching: boolean;
  readonly searchResults: UserSearchResult[];
  readonly friends: Friend[];
  readonly sentRequests: SentFriendRequest[];
  readonly pendingRequests: PendingFriendRequest[];
  readonly currentUserId: number | string | undefined;
  readonly onGoToRequests: () => void;
  readonly onAddFriend: (username: string) => void;
  readonly sendingRequestTo: number | string | null;
  readonly onMoreActions: (user: UserRef) => void;
  readonly onScanQr: () => void;
  readonly inputRef?: React.Ref<TextInputInstance>;
}

type SearchUserResultRowProps = Omit<
  SearchUsersWidgetProps,
  | "searchQuery"
  | "onChangeQuery"
  | "searching"
  | "searchResults"
  | "onScanQr"
  | "inputRef"
> & { readonly result: UserSearchResult; readonly last: boolean };

function SearchUserResultRow({
  result,
  last,
  friends,
  sentRequests,
  pendingRequests,
  currentUserId,
  styles,
  colors,
  onGoToRequests,
  onAddFriend,
  sendingRequestTo,
  onMoreActions,
}: SearchUserResultRowProps): React.JSX.Element {
  const isFriend = friends.some((f) => f.id === result.id);
  const hasSent = sentRequests.some((r) => r.receiverId === result.id);
  const hasPending = pendingRequests.some((r) => r.senderId === result.id);

  let action: React.ReactNode;
  if (result.id === currentUserId) {
    action = (
      <Text style={styles.friendMeta}>You</Text>
    );
  } else if (isFriend) {
    action = (
      <Text style={styles.friendMeta}>Friends</Text>
    );
  } else if (hasSent) {
    action = (
      <Text style={styles.friendMeta}>Pending</Text>
    );
  } else if (hasPending) {
    action = (
      <Button
        size='sm'
        variant='quiet'
        label='Respond'
        onPress={onGoToRequests}
      />
    );
  } else if (sendingRequestTo === result.username) {
    action = <ActivityIndicator size='small' color={colors.accent} />;
  } else {
    action = (
      <Button
        size='sm'
        variant='quiet'
        label='Add friend'
        onPress={() => onAddFriend(result.username)}
      />
    );
  }

  return (
    <View style={[styles.personRow, !last && styles.rowDivider]}>
      <View style={styles.friendInfo}>
        <Avatar name={result.username} size={44} />
        <View style={styles.friendDetails}>
          <Text style={styles.friendName}>{result.username}</Text>
        </View>
      </View>
      <View style={styles.rowActions}>
        {action}
        {result.id !== currentUserId && (
          <IconButton
            icon='more'
            label={`Report or block ${result.username}`}
            onPress={() => onMoreActions({ id: result.id, username: result.username })}
          />
        )}
      </View>
    </View>
  );
}

export function SearchUsersWidget({
  styles,
  colors,
  searchQuery,
  onChangeQuery,
  searching,
  searchResults,
  friends,
  sentRequests,
  pendingRequests,
  currentUserId,
  onGoToRequests,
  onAddFriend,
  sendingRequestTo,
  onMoreActions,
  onScanQr,
  inputRef,
}: SearchUsersWidgetProps): React.JSX.Element {
  const query = searchQuery.trim();
  let noResultsText: React.ReactNode = null;
  if (query.length > 0 && query.length < MIN_USER_SEARCH_LENGTH)
    noResultsText = `Type at least ${MIN_USER_SEARCH_LENGTH} letters of a username`;
  else if (query && !searching && searchResults.length === 0)
    noResultsText = "No users found";
  const noResults = noResultsText && (
    <Text style={styles.emptyTextSmall}>{noResultsText}</Text>
  );
  return (
    <View>
      <View style={styles.searchBarRow}>
        <View style={styles.searchContainer}>
          <TextInput
            ref={inputRef}
            style={styles.searchInput}
            placeholder='Search by username (3+ letters)'
            placeholderTextColor={colors.textMuted}
            accessibilityLabel='Search users by username'
            value={searchQuery}
            onChangeText={onChangeQuery}
            autoCapitalize='none'
            autoCorrect={false}
          />
          {searching && (
            <ActivityIndicator
              style={styles.searchLoader}
              size='small'
              color={colors.accent}
            />
          )}
        </View>
        <TouchableOpacity
          style={styles.scanButton}
          onPress={onScanQr}
          accessibilityRole='button'
          accessibilityLabel="Scan a friend's QR code"
        >
          <Icon name='camera' color={colors.textPrimary} />
        </TouchableOpacity>
      </View>
      {searchResults.length > 0 ? (
        <View>
          {searchResults.map((result, i) => (
            <SearchUserResultRow
              key={String(result.id)}
              result={result}
              last={i === searchResults.length - 1}
              friends={friends}
              sentRequests={sentRequests}
              pendingRequests={pendingRequests}
              currentUserId={currentUserId}
              styles={styles}
              colors={colors}
              onGoToRequests={onGoToRequests}
              onAddFriend={onAddFriend}
              sendingRequestTo={sendingRequestTo}
              onMoreActions={onMoreActions}
            />
          ))}
        </View>
      ) : (
        noResults
      )}
    </View>
  );
}
