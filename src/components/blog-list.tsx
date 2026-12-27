import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import type { ReactElement } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { ListMore, loadMore } from "@/components/list-more";
import { LoadState } from "@/components/load-state";
import { PrivatePhoto } from "@/components/post-photos";
import { useAuth } from "@/lib/auth";
import { BLOG_COVERS, blogKeys, fetchBlogPage, nextBlogCursor } from "@/lib/blog";
import { longDate, timeAgo } from "@/lib/time";
import { usePullToRefresh, useRefreshOnFocus } from "@/lib/use-refresh";
import type { BlogList as ListKind, BlogRow } from "@/types/db";

type Props = {
  list: ListKind;
  header?: ReactElement;
  emptyText: string;
  emptyHint?: string;
};

// Yayınlananlar, kaydedilenler ve taslaklar aynı listeyi kullanıyor
export function BlogList({ list, header, emptyText, emptyHint }: Props) {
  const { user, loading } = useAuth();
  const queryKey = blogKeys.list(list, user?.id);

  const posts = useInfiniteQuery({
    queryKey,
    enabled: !loading,
    queryFn: ({ pageParam }) => fetchBlogPage(list, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => nextBlogCursor(list, lastPage),
  });
  useRefreshOnFocus(blogKeys.all);
  const pull = usePullToRefresh(posts.refetch);

  return (
    <FlatList
      data={posts.data?.pages.flat() ?? []}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <BlogCard post={item} />}
      onEndReached={() => loadMore(posts)}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl {...pull} tintColor="#60a5fa" />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <LoadState
          isLoading={posts.isPending}
          error={posts.error}
          errorText="Yazılar yüklenemedi."
          emptyText={emptyText}
          emptyHint={emptyHint}
          onRetry={() => posts.refetch()}
        />
      }
      ListFooterComponent={<ListMore query={posts} />}
    />
  );
}

function BlogCard({ post }: { post: BlogRow }) {
  const router = useRouter();
  const { id, title, summary, cover, community_name, published_at } = post;

  return (
    <Pressable
      onPress={() =>
        router.push(
          published_at
            ? { pathname: "/blog/[id]", params: { id } }
            : { pathname: "/edit-blog/[id]", params: { id } }
        )
      }
      className="border-b border-zinc-900 px-4 py-5 active:bg-zinc-900"
      accessibilityRole="button"
      accessibilityLabel={title || "Başlıksız taslak"}
    >
      {cover ? (
        <View className="mb-4 overflow-hidden rounded-xl bg-zinc-900" style={{ aspectRatio: 2 }}>
          <PrivatePhoto photo={cover} fit="cover" bucket={BLOG_COVERS} />
        </View>
      ) : null}
      <Text className="text-xl font-bold leading-7 text-white">{title || "Başlıksız taslak"}</Text>
      {summary ? (
        <Text className="mt-1.5 text-[15px] leading-6 text-zinc-300" numberOfLines={3}>
          {summary}
        </Text>
      ) : null}
      <Text className="mt-2 text-sm text-zinc-500">
        {published_at
          ? `${community_name} · ${longDate(published_at)}`
          : `Taslak · ${post.editor_name ?? "Silinmiş hesap"}, ${timeAgo(post.updated_at!)}`}
      </Text>
    </Pressable>
  );
}
