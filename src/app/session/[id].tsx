import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { LoadState } from "@/components/load-state";
import { QuestionItem } from "@/components/question-item";
import { ScreenHeader } from "@/components/screen-header";
import { useAuth } from "@/lib/auth";
import { confirmAction } from "@/lib/confirm";
import { eventKeys, fetchEvent } from "@/lib/events";
import {
  askQuestion,
  fetchQuestions,
  fetchSession,
  leaveSpeakers,
  MAX_QUESTION,
  MIN_QUESTION,
  programKeys,
  QUESTION_REFRESH,
  sessionTime,
} from "@/lib/program";
import { dayTitle } from "@/lib/time";
import { useDraft } from "@/lib/use-draft";
import { usePullToRefresh } from "@/lib/use-refresh";
import type { SessionRow } from "@/types/db";

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const [draft, setDraft, clearSent] = useDraft(`question-${id}`);

  const session = useQuery({
    queryKey: programKeys.session(id),
    queryFn: () => fetchSession(id),
  });
  const eventId = session.data?.event_id;

  const event = useQuery({
    queryKey: eventKeys.detail(eventId ?? ""),
    enabled: Boolean(eventId),
    queryFn: () => fetchEvent(eventId!),
  });
  const canManage = event.data?.can_manage ?? false;
  const isInside = canManage || (event.data?.joined_by_me ?? false);

  const questions = useQuery({
    queryKey: programKeys.questions(id),
    enabled: isInside,
    queryFn: () => fetchQuestions(id),
    refetchInterval: isFocused ? QUESTION_REFRESH : false,
  });

  const pull = usePullToRefresh(() =>
    Promise.all([
      session.refetch(),
      event.refetch(),
      isInside ? questions.refetch() : undefined,
    ])
  );

  const ask = useMutation({
    mutationFn: (text: string) => askQuestion(id, text),
    onSuccess: (_asked, text) => {
      clearSent(text);
      return queryClient.invalidateQueries({ queryKey: programKeys.all });
    },
  });
  const canAsk = draft.trim().length >= MIN_QUESTION && !ask.isPending;

  if (!session.data || !event.data) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950">
        <ScreenHeader title="Oturum" />
        <LoadState
          fill
          isLoading={session.isLoading || event.isLoading}
          error={session.error ?? event.error}
          errorText="Oturum yüklenemedi."
          emptyText="Bu oturum artık yok."
          onRetry={() => Promise.all([session.refetch(), eventId ? event.refetch() : undefined])}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <ScreenHeader title={session.data.event_title}>
          {canManage ? (
            <Pressable
              onPress={() =>
                router.push({ pathname: "/edit-session/[id]", params: { id, eventId } })
              }
              hitSlop={8}
              className="tap"
              accessibilityRole="button"
              accessibilityLabel="Oturumu düzenle"
            >
              <Ionicons name="pencil-outline" size={20} color="#878791" />
            </Pressable>
          ) : null}
        </ScreenHeader>

        <FlatList
          className="flex-1"
          data={isInside ? questions.data : []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <QuestionItem question={item} sessionId={id} canManage={canManage} />
          )}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl {...pull} tintColor="#60a5fa" />}
          ListHeaderComponent={<SessionIntro session={session.data} />}
          ListEmptyComponent={
            isInside ? (
              <LoadState
                isLoading={questions.isLoading}
                error={questions.error}
                errorText="Sorular yüklenemedi."
                emptyText="Henüz soru yok."
                emptyHint="İlk soruyu sen sor. Diğer katılımcılar oy verir, en çok oy alan üste çıkar."
                onRetry={() => questions.refetch()}
              />
            ) : (
              <View className="items-center px-8 py-12">
                <Text className="text-center text-base text-zinc-400">
                  Soruları görmek ve sormak için etkinliğe katıl.
                </Text>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/event/[id]",
                      params: { id: session.data!.event_id },
                    })
                  }
                  className="mt-4 rounded-xl border border-zinc-800 px-5 py-3 active:bg-zinc-900"
                  accessibilityRole="button"
                >
                  <Text className="font-medium text-white">Etkinliği aç</Text>
                </Pressable>
              </View>
            )
          }
        />

        {ask.error ? (
          <Text className="px-4 pb-2 text-sm text-red-400">{ask.error.message}</Text>
        ) : null}

        {isInside ? (
          <View className="flex-row items-end gap-3 border-t border-zinc-900 px-4 py-3">
            <TextInput
              className="max-h-32 flex-1 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-[15px] text-white"
              placeholder="Konuşmacıya sor"
              placeholderTextColor="#878791"
              multiline
              value={draft}
              onChangeText={setDraft}
              maxLength={MAX_QUESTION}
              accessibilityLabel="Konuşmacıya sor"
            />
            <Pressable
              onPress={() => ask.mutate(draft)}
              disabled={!canAsk}
              className={`h-10 w-10 items-center justify-center rounded-full ${
                canAsk ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
              }`}
              accessibilityRole="button"
              accessibilityLabel="Soruyu gönder"
            >
              {ask.isPending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="arrow-up" size={20} color="#fff" />
              )}
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SessionIntro({ session }: { session: SessionRow }) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const leave = useMutation({
    mutationFn: () => leaveSpeakers(session.id, user!.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: programKeys.all }),
  });

  return (
    <View className="border-b border-zinc-900 px-4 py-5">
      <Text className="text-sm font-semibold text-blue-400">
        {`${dayTitle(session.starts_at)}, ${sessionTime(session)}`}
      </Text>
      <Text className="mt-1 text-2xl font-bold text-white" accessibilityRole="header">
        {session.title}
      </Text>
      {session.description ? (
        <Text className="mt-3 text-[15px] leading-6 text-zinc-300">{session.description}</Text>
      ) : null}

      {session.speakers.length ? (
        <View className="mt-4 gap-3">
          {session.speakers.map((speaker, index) => {
            const row = (
              <>
                <Avatar name={speaker.name} url={speaker.avatar_url} />
                <View className="flex-1">
                  <Text className="font-semibold text-white">{speaker.name}</Text>
                  <Text className="text-sm text-zinc-500">
                    {speaker.username ? `@${speaker.username}` : "Konuşmacı"}
                  </Text>
                </View>
              </>
            );
            return speaker.user_id ? (
              <Pressable
                key={speaker.user_id}
                onPress={() =>
                  router.push({ pathname: "/user/[id]", params: { id: speaker.user_id! } })
                }
                className="flex-row items-center gap-3"
                accessibilityRole="button"
              >
                {row}
              </Pressable>
            ) : (
              <View key={`${index}-${speaker.name}`} className="flex-row items-center gap-3">
                {row}
              </View>
            );
          })}
        </View>
      ) : null}

      {session.speakers.some((speaker) => speaker.user_id === user?.id) ? (
        <Text
          onPress={() =>
            confirmAction("Bu oturumun konuşmacıları arasından çıkarılmak istiyor musun?", "Çık", () =>
              leave.mutate()
            )
          }
          className="mt-4 self-start text-sm text-zinc-500"
          accessibilityRole="button"
        >
          {leave.error ? "Çıkarılamadın, tekrar dene" : "Konuşmacılar arasından çık"}
        </Text>
      ) : null}
    </View>
  );
}
