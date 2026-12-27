import type {
  InfiniteData,
  UseInfiniteQueryResult,
} from "@tanstack/react-query";
import type { ReactElement } from "react";
import { FlatList, RefreshControl } from "react-native";

import { ListMore, loadMore } from "@/components/list-more";
import { LoadState } from "@/components/load-state";
import { PostCard } from "@/components/post-card";
import { usePullToRefresh } from "@/lib/use-refresh";
import type { FeedRow } from "@/types/db";

type Props = {
  query: UseInfiniteQueryResult<InfiniteData<FeedRow[], string | null>>;
  header?: ReactElement;
  emptyTitle: string;
  emptyHint?: string;
  // Listeyle birlikte yenilenmesi gereken başka sorgular varsa
  onRefresh?: () => Promise<unknown>;
  // Etkinliğin kendi sayfasında her kartta etkinlik adını tekrarlamaya gerek yok
  showEvent?: boolean;
  canManageEvent?: boolean;
  // Listenin sonuna gelince görünür
  footer?: ReactElement;
};

// Aşağı indikçe devamını yükleyen gönderi listesi; akış ve profil aynı listeyi kullanıyor
export function PostList({
  query,
  header,
  emptyTitle,
  emptyHint,
  onRefresh,
  showEvent,
  canManageEvent,
  footer,
}: Props) {
  const pull = usePullToRefresh(() => Promise.all([query.refetch(), onRefresh?.()]));
  const posts = query.data?.pages.flat() ?? [];

  return (
    <FlatList
      data={posts}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <PostCard post={item} showEvent={showEvent} canManageEvent={canManageEvent} />
      )}
      keyboardShouldPersistTaps="handled"
      onEndReached={() => loadMore(query)}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl {...pull} tintColor="#60a5fa" />
      }
      ListHeaderComponent={header}
      ListEmptyComponent={
        <LoadState
          isLoading={query.isLoading}
          error={query.error}
          errorText="Gönderiler yüklenemedi."
          emptyText={emptyTitle}
          emptyHint={emptyHint}
          onRetry={() => query.refetch()}
        />
      }
      ListFooterComponent={
        <ListMore query={query}>
          {query.isSuccess && !query.hasNextPage ? footer : null}
        </ListMore>
      }
    />
  );
}
