import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useIsFocused, useRouter } from "expo-router";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { ListMore, loadMore } from "@/components/list-more";
import { LoadState } from "@/components/load-state";
import { ScreenHeader } from "@/components/screen-header";
import {
  CONVERSATION_PAGE_SIZE,
  fetchConversationPage,
  fetchMessagesOpen,
  messageKeys,
} from "@/lib/messages";
import { timeAgo } from "@/lib/time";
import { usePullToRefresh, useRefreshOnFocus } from "@/lib/use-refresh";
import type { ConversationRow } from "@/types/db";

export default function MessagesScreen() {
  const isFocused = useIsFocused();
  const list = useInfiniteQuery({
    queryKey: messageKeys.list,
    queryFn: ({ pageParam }) => fetchConversationPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.length < CONVERSATION_PAGE_SIZE
        ? undefined
        : lastPage[lastPage.length - 1].last_message_at,
    refetchInterval: isFocused ? 20_000 : false,
  });
  const pull = usePullToRefresh(list.refetch);
  useRefreshOnFocus(messageKeys.list);

  const isOpen = useQuery({ queryKey: messageKeys.open, queryFn: fetchMessagesOpen });

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title="Mesajlar" />

      {isOpen.data === false ? (
        <View className="border-b border-zinc-900 bg-zinc-900 px-4 py-3">
          <Text className="text-sm leading-5 text-zinc-300">
            Mesajların kapalı, kimse sana yazamaz.{" "}
            <Link href="/account" className="text-blue-400">
              Hesap ayarları
            </Link>
          </Text>
        </View>
      ) : null}

      <FlatList
        data={list.data?.pages.flat()}
        keyExtractor={(item) => item.user_id}
        renderItem={({ item }) => <ConversationItem conversation={item} />}
        onEndReached={() => loadMore(list)}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl {...pull} tintColor="#60a5fa" />}
        ListEmptyComponent={
          <LoadState
            isLoading={list.isLoading}
            error={list.error}
            errorText="Mesajlar yüklenemedi."
            emptyText="Henüz mesajın yok."
            emptyHint="Aynı etkinliğe katıldığın ya da karşılıklı takipleştiğin birinin profilinden Mesaj yaz'a dokun."
            onRetry={() => list.refetch()}
          />
        }
        ListFooterComponent={<ListMore query={list} />}
      />
    </SafeAreaView>
  );
}

function ConversationItem({ conversation }: { conversation: ConversationRow }) {
  const router = useRouter();
  const { user_id, last_message, last_is_mine, is_unread } = conversation;
  const name = conversation.display_name ?? conversation.username;

  return (
    <Pressable
      onPress={() => router.push({ pathname: "/messages/[id]", params: { id: user_id } })}
      className="flex-row items-center gap-3 border-b border-zinc-900 px-4 py-3.5 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Avatar name={name} url={conversation.avatar_url} />
      <View className="flex-1">
        <View className="flex-row items-center gap-2">
          <Text className="flex-1 font-semibold text-white" numberOfLines={1}>
            {name}
          </Text>
          <Text className="text-xs text-zinc-500">{timeAgo(conversation.last_message_at)}</Text>
        </View>
        <Text
          className={`mt-0.5 text-sm ${is_unread ? "font-medium text-zinc-200" : "text-zinc-500"}`}
          numberOfLines={1}
        >
          {last_is_mine ? `Sen: ${last_message}` : last_message}
        </Text>
      </View>
      {is_unread ? (
        <View className="h-2 w-2 rounded-full bg-blue-400" accessibilityLabel="Okunmadı" />
      ) : null}
    </Pressable>
  );
}
