import Ionicons from "@expo/vector-icons/Ionicons";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ListMore, loadMore } from "@/components/list-more";
import { LoadState } from "@/components/load-state";
import { MessageItem } from "@/components/message-item";
import { ReportButton } from "@/components/report-button";
import { ScreenHeader } from "@/components/screen-header";
import { confirmDelete } from "@/lib/confirm";
import {
  clearConversation,
  fetchConversation,
  fetchMessagePage,
  markConversationRead,
  MAX_MESSAGE,
  MESSAGE_CHECK_MS,
  MESSAGE_PAGE_SIZE,
  messageKeys,
  sendMessage,
  statusText,
} from "@/lib/messages";
import { fetchProfile, profileKeys } from "@/lib/profiles";
import { useDraft } from "@/lib/use-draft";
import { useGoBack } from "@/lib/use-go-back";

// Bilgisayarda Enter gönderir, Shift+Enter alt satıra geçer. Telefonda Enter hep alt satır.
const ENTER_SENDS = Platform.OS === "web" && window.matchMedia("(pointer: fine)").matches;

export default function ConversationScreen() {
  // id: karşıdaki kişi
  // about: yazmaya bir ilandan başlandıysa ilanın başlığı
  const { id, about } = useLocalSearchParams<{ id: string; about?: string }>();
  const router = useRouter();
  const goBack = useGoBack();
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const [draft, setDraft, clearSent] = useDraft(
    `message-${id}`,
    about ? `"${about}" ilanın için yazıyorum. ` : ""
  );

  const profile = useQuery({
    queryKey: profileKeys.detail(id),
    queryFn: () => fetchProfile(id),
  });

  const info = useQuery({
    queryKey: messageKeys.status(id),
    queryFn: () => fetchConversation(id),
    staleTime: 0,
    refetchInterval: isFocused ? MESSAGE_CHECK_MS : false,
  });

  const messages = useInfiniteQuery({
    queryKey: messageKeys.with(id),
    queryFn: ({ pageParam }) => fetchMessagePage(id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.length < MESSAGE_PAGE_SIZE ? undefined : lastPage[lastPage.length - 1].created_at,
    staleTime: 0,
  });
  const { refetch } = messages;

  const rows = messages.data?.pages.flat() ?? [];

  // Son mesajın zamanı ekrandakiyle aynı değilse yeni mesaj gelmiş ya da sonuncusu silinmiş
  const lastMessageAt = info.data?.last_message_at ?? null;
  const shownUntil = rows[0]?.created_at ?? null;
  const isChanged =
    messages.data !== undefined && info.data !== undefined && lastMessageAt !== shownUntil;
  const { isFetching } = messages;
  const checkedAt = info.dataUpdatedAt;
  useEffect(() => {
    // checkedAt: yenileme başarısız olduysa bir sonraki kontrolde yeniden denensin
    if (isChanged && !isFetching) refetch();
  }, [isChanged, lastMessageAt, checkedAt, refetch]);

  const lastIncoming = rows.find((row) => row.sender_id === id)?.created_at;
  useEffect(() => {
    if (isFocused && lastIncoming) markConversationRead(queryClient, id, lastIncoming);
  }, [isFocused, lastIncoming, id, queryClient]);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: messageKeys.list });
    return Promise.all([info.refetch(), refetch()]);
  }

  const name = profile.data?.display_name ?? profile.data?.username ?? "";

  const send = useMutation({
    mutationFn: async (text: string) => {
      const result = await sendMessage(id, text.trim()).catch(() => {
        throw new Error("Mesaj gönderilemedi. Tekrar dene.");
      });
      if (result !== "sent") {
        info.refetch();
        throw new Error(statusText(result, name));
      }
    },
    onSuccess: (_sent, text) => {
      clearSent(text);
      return refresh();
    },
  });

  const clear = useMutation({
    mutationFn: () => clearConversation(id),
    onSuccess: () => {
      goBack();
      queryClient.removeQueries({ queryKey: messageKeys.with(id) });
      queryClient.invalidateQueries({ queryKey: messageKeys.all });
    },
  });

  if (!profile.data || !info.data || info.data.status === "not_found") {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950">
        <ScreenHeader title="Mesajlar" />
        <LoadState
          fill
          isLoading={profile.isLoading || info.isLoading}
          error={profile.error ?? info.error}
          errorText="Konuşma yüklenemedi."
          emptyText={statusText("not_found", name)}
          onRetry={() => Promise.all([profile.refetch(), info.refetch()])}
        />
      </SafeAreaView>
    );
  }

  const { status } = info.data;
  const canSend = draft.trim().length > 0 && !send.isPending;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <ScreenHeader
          title={name}
          titleLabel={`${name} profilini aç`}
          onPressTitle={() => router.push({ pathname: "/user/[id]", params: { id } })}
        >
          {rows.length ? (
            <Pressable
              onPress={() =>
                confirmDelete(
                  "Konuşma senden silinsin mi? Karşındaki okumaya devam eder.",
                  () => clear.mutate()
                )
              }
              disabled={clear.isPending}
              hitSlop={8}
              className="tap"
              accessibilityRole="button"
              accessibilityLabel="Konuşmayı sil"
            >
              <Ionicons name="trash-outline" size={20} color="#878791" />
            </Pressable>
          ) : null}
          <ReportButton kind="user" targetId={id} userId={id} name={name} />
        </ScreenHeader>
        {clear.error ? (
          <Text className="px-4 pt-2 text-sm text-red-400">
            Konuşma silinemedi. Tekrar dene.
          </Text>
        ) : null}

        {rows.length ? (
          <FlatList
            className="flex-1"
            contentContainerClassName="py-3"
            // En yeni mesaj altta dursun, eskiler yukarı kaydırdıkça gelsin
            inverted
            data={rows}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) => {
              const older = rows[index + 1];
              return (
                <MessageItem
                  message={item}
                  userId={id}
                  name={name}
                  showDay={
                    older
                      ? new Date(older.created_at).toDateString() !==
                        new Date(item.created_at).toDateString()
                      : !messages.hasNextPage
                  }
                  onDeleted={refresh}
                />
              );
            }}
            keyboardShouldPersistTaps="handled"
            onEndReached={() => loadMore(messages)}
            onEndReachedThreshold={0.5}
            ListFooterComponent={<ListMore query={messages} />}
          />
        ) : (
          <LoadState
            fill
            isLoading={messages.isLoading}
            error={messages.error}
            errorText="Mesajlar yüklenemedi."
            emptyText="Burada henüz mesaj yok."
            emptyHint="Üyelerden yalnızca ikiniz görürsünüz. Şikâyet edilen mesajı organizatörler inceler."
            onRetry={() => refetch()}
          />
        )}

        {send.error ? (
          <Text className="px-4 pb-2 text-sm text-red-400">{send.error.message}</Text>
        ) : null}

        {status === "ok" ? (
          <View className="flex-row items-end gap-3 border-t border-zinc-900 px-4 py-3">
            <TextInput
              className="max-h-32 flex-1 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-[15px] text-white"
              placeholder="Mesaj yaz"
              placeholderTextColor="#878791"
              multiline
              value={draft}
              onChangeText={setDraft}
              onKeyPress={(event) => {
                const key = event.nativeEvent as unknown as KeyboardEvent;
                if (ENTER_SENDS && key.key === "Enter" && !key.shiftKey && !key.isComposing) {
                  event.preventDefault();
                  if (canSend) send.mutate(draft);
                }
              }}
              maxLength={MAX_MESSAGE}
              accessibilityLabel="Mesaj yaz"
            />
            <Pressable
              onPress={() => send.mutate(draft)}
              disabled={!canSend}
              className={`h-10 w-10 items-center justify-center rounded-full ${
                canSend ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
              }`}
              accessibilityRole="button"
              accessibilityLabel="Mesajı gönder"
            >
              {send.isPending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="arrow-up" size={20} color="#fff" />
              )}
            </Pressable>
          </View>
        ) : (
          <View className="border-t border-zinc-900 px-4 py-4">
            <Text className="text-center text-sm leading-5 text-zinc-400">
              {statusText(status, name)}
            </Text>
            {status === "my_off" ? (
              <Link href="/account" className="mt-2 text-center text-sm text-blue-400">
                Hesap ayarlarını aç
              </Link>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
