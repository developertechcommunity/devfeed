import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ListMore, loadMore } from "@/components/list-more";
import { LoadState } from "@/components/load-state";
import { MessagesLink } from "@/components/messages-link";
import { NotificationItem } from "@/components/notification-item";
import {
  fetchNotificationPage,
  fetchUnreadCount,
  markSeenAsRead,
  NOTIFICATION_PAGE_SIZE,
  notificationKeys,
} from "@/lib/notifications";
import { usePullToRefresh } from "@/lib/use-refresh";

export default function NotificationsScreen() {
  const queryClient = useQueryClient();

  const list = useInfiniteQuery({
    queryKey: notificationKeys.list,
    queryFn: ({ pageParam }) => fetchNotificationPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.length < NOTIFICATION_PAGE_SIZE
        ? undefined
        : lastPage[lastPage.length - 1].created_at,
  });
  const { refetch } = list;
  const pull = usePullToRefresh(refetch);

  const unread = useQuery({
    queryKey: notificationKeys.unread,
    queryFn: fetchUnreadCount,
  });

  // Ekran açıkken yeni bildirim gelirse liste de yenilensin
  useEffect(() => {
    if (unread.data) refetch({ cancelRefetch: false });
  }, [unread.data, refetch]);

  // Okundu işareti ekrandan çıkarken konuyor; bakarken yenileri ayırt edilebilsin
  useFocusEffect(
    useCallback(() => {
      refetch({ cancelRefetch: false });
      return () => {
        markSeenAsRead(queryClient);
      };
    }, [refetch, queryClient])
  );

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <View className="flex-row items-center justify-between border-b border-zinc-900 px-4 py-3">
        <Text className="text-xl font-bold text-white" accessibilityRole="header">
          Bildirimler
        </Text>
        <MessagesLink />
      </View>

      <FlatList
        data={list.data?.pages.flat()}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <NotificationItem notification={item} />}
        onEndReached={() => loadMore(list)}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl {...pull} tintColor="#60a5fa" />
        }
        ListEmptyComponent={
          <LoadState
            isLoading={list.isLoading}
            error={list.error}
            errorText="Bildirimler yüklenemedi."
            emptyText="Henüz bildirim yok."
            emptyHint="Yorum, beğeni, takip, özel mesaj ve etkinlik sohbetleri burada görünür."
            onRetry={() => refetch()}
          />
        }
        ListFooterComponent={<ListMore query={list} />}
      />
    </SafeAreaView>
  );
}
