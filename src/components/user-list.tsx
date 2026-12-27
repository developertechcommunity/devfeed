import type { ReactElement, ReactNode } from "react";
import { FlatList } from "react-native";

import { ListMore, loadMore, type MoreQuery } from "@/components/list-more";
import { LoadState } from "@/components/load-state";
import { UserRow } from "@/components/user-row";
import type { UserSummary } from "@/types/db";

type Props = {
  users: UserSummary[] | undefined;
  isLoading: boolean;
  error: Error | null;
  emptyText: string;
  onRetry: () => void;
  // Sayfa sayfa yüklenen listede sorgunun kendisi
  more?: MoreQuery;
  footer?: ReactElement;
  // Satırın sağında duracak düğme
  renderAction?: (user: UserSummary) => ReactNode;
};

export function UserList({
  users,
  isLoading,
  error,
  emptyText,
  onRetry,
  more,
  footer,
  renderAction,
}: Props) {
  return (
    <FlatList
      className="flex-1"
      data={users}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <UserRow user={item} action={renderAction?.(item)} />}
      keyboardShouldPersistTaps="handled"
      onEndReached={() => more && loadMore(more)}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={
        <LoadState
          isLoading={isLoading}
          error={error}
          errorText="Liste yüklenemedi."
          emptyText={emptyText}
          onRetry={onRetry}
        />
      }
      ListFooterComponent={more ? <ListMore query={more}>{footer}</ListMore> : footer}
    />
  );
}
