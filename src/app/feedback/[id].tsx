import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Field } from "@/components/form-field";
import { LoadState } from "@/components/load-state";
import { ScreenHeader } from "@/components/screen-header";
import { confirmDelete } from "@/lib/confirm";
import { eventKeys, fetchEvent } from "@/lib/events";
import {
  deleteMyFeedback,
  feedbackKeys,
  fetchFeedback,
  fetchMyFeedback,
  MAX_FEEDBACK,
  MIN_FEEDBACK,
  RATINGS,
  removeFeedbackComment,
  saveFeedback,
} from "@/lib/feedback";
import { useGoBack } from "@/lib/use-go-back";
import { useUnsavedForm } from "@/lib/use-unsaved";
import { usePullToRefresh } from "@/lib/use-refresh";
import type { FeedbackResults, MyFeedback } from "@/types/db";

// Katılan burada puan verir, organizatör aynı adreste sonuçları görür
export default function FeedbackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useQuery({ queryKey: eventKeys.detail(id), queryFn: () => fetchEvent(id) });
  const canManage = event.data?.can_manage ?? false;
  const canRate = !canManage && (event.data?.joined_by_me ?? false);

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader
        title={canManage ? "Değerlendirmeler" : "Etkinliği değerlendir"}
        backTo={{ pathname: "/event/[id]", params: { id } }}
      />
      {canManage ? (
        <Results eventId={id} title={event.data!.title} />
      ) : canRate ? (
        <MyRating eventId={id} title={event.data!.title} />
      ) : (
        <LoadState
          fill
          isLoading={event.isLoading}
          error={event.error}
          errorText="Etkinlik yüklenemedi."
          emptyText="Yalnızca etkinliğe katılanlar değerlendirebilir."
          onRetry={() => event.refetch()}
        />
      )}
    </SafeAreaView>
  );
}

function MyRating({ eventId, title }: { eventId: string; title: string }) {
  const mine = useQuery({
    queryKey: [...feedbackKeys.mine(eventId), "form"],
    queryFn: () => fetchMyFeedback(eventId),
    staleTime: 0,
    gcTime: 0,
  });

  if (!mine.isFetchedAfterMount || mine.data === undefined) {
    return (
      <LoadState
        fill
        isLoading={!mine.isFetchedAfterMount}
        error={mine.error}
        errorText="Değerlendirmen yüklenemedi."
        emptyText=""
        onRetry={() => mine.refetch()}
      />
    );
  }
  return <RatingForm eventId={eventId} title={title} mine={mine.data} />;
}

function RatingForm({
  eventId,
  title,
  mine,
}: {
  eventId: string;
  title: string;
  mine: MyFeedback | null;
}) {
  const goBack = useGoBack({ pathname: "/event/[id]", params: { id: eventId } });
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [comment, setComment] = useState(mine?.comment ?? "");

  const leaveFreely = useUnsavedForm(rating, comment);

  const onSuccess = () => {
    queryClient.invalidateQueries({ queryKey: feedbackKeys.all });
    leaveFreely();
    goBack();
  };
  const save = useMutation({
    mutationFn: () => saveFeedback(eventId, rating, comment),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: () => deleteMyFeedback(eventId), onSuccess });
  const isPending = save.isPending || remove.isPending;
  const canSave = rating > 0 && !isPending;
  const error = save.error ?? remove.error;

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1">
      <ScrollView contentContainerClassName="px-4 py-6" keyboardShouldPersistTaps="handled">
        <Text className="text-2xl font-bold text-white">{title}</Text>
        <Text className="mt-2 text-sm leading-5 text-zinc-400">
          Organizatörler puanları ve yorumları adın olmadan görür. Yorumunda yazdıklarından kim
          olduğun anlaşılabilir. Diğer katılımcılar sonuçları görmez.
        </Text>

        <View className="mt-6 flex-row gap-2" accessibilityRole="radiogroup">
          {RATINGS.map((label, index) => {
            const value = index + 1;
            return (
              <Pressable
                key={label}
                onPress={() => setRating(value)}
                className="h-12 w-12 items-center justify-center rounded-xl active:bg-zinc-900"
                accessibilityRole="radio"
                accessibilityState={{ checked: rating === value }}
                accessibilityLabel={`${value} yıldız, ${label}`}
              >
                <Ionicons
                  name={value <= rating ? "star" : "star-outline"}
                  size={32}
                  color={value <= rating ? "#fbbf24" : "#878791"}
                />
              </Pressable>
            );
          })}
        </View>
        <Text className="mt-2 text-sm text-zinc-400">
          {rating ? RATINGS[rating - 1] : "Puan vermek için bir yıldıza dokun."}
        </Text>

        <View className="mt-6">
          <Field
            label="Yorumun (isteğe bağlı)"
            placeholder="Ne iyiydi, bir dahakine ne değişsin?"
            multiline
            textAlignVertical="top"
            value={comment}
            onChangeText={setComment}
            maxLength={MAX_FEEDBACK}
          />
        </View>

        {error ? <Text className="mt-3 text-sm text-red-400">{error.message}</Text> : null}

        <Pressable
          onPress={() => save.mutate()}
          disabled={!canSave}
          className={`mt-5 items-center rounded-xl py-3.5 ${
            canSave ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
          }`}
          accessibilityRole="button"
        >
          <Text className="font-semibold text-white">
            {save.isPending ? "Gönderiliyor" : mine ? "Güncelle" : "Gönder"}
          </Text>
        </Pressable>
        {mine ? (
          <Pressable
            onPress={() => confirmDelete("Değerlendirmen silinsin mi?", () => remove.mutate())}
            disabled={isPending}
            className="mt-3 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
            accessibilityRole="button"
          >
            <Text className="font-medium text-red-400">Değerlendirmemi sil</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Results({ eventId, title }: { eventId: string; title: string }) {
  const results = useQuery({
    queryKey: feedbackKeys.results(eventId),
    queryFn: () => fetchFeedback(eventId),
    staleTime: 0,
  });
  const pull = usePullToRefresh(results.refetch);

  return (
    <ScrollView
      contentContainerClassName="px-4 py-6"
      refreshControl={<RefreshControl {...pull} tintColor="#60a5fa" />}
    >
      <Text className="text-2xl font-bold text-white">{title}</Text>
      {!results.data || results.data.ratings === null ? (
        <LoadState
          isLoading={results.isLoading}
          error={results.error}
          errorText="Sonuçlar yüklenemedi."
          emptyText={
            results.data?.total ? `${results.data.total} değerlendirme geldi.` : "Henüz değerlendirme yok."
          }
          emptyHint={`Kimin ne yazdığı anlaşılmasın diye sonuçlar ${MIN_FEEDBACK} değerlendirmeden sonra açılır.`}
          onRetry={() => results.refetch()}
        />
      ) : (
        <Summary results={results.data} ratings={results.data.ratings} />
      )}
    </ScrollView>
  );
}

function Summary({ results, ratings }: { results: FeedbackResults; ratings: number[] }) {
  const { total, average, comments } = results;

  return (
    <>
      <View className="mt-5 flex-row items-center gap-3">
        <Ionicons name="star" size={28} color="#fbbf24" />
        <Text className="text-3xl font-bold text-white">
          {Number(average).toLocaleString("tr-TR", { minimumFractionDigits: 1 })}
        </Text>
        <Text className="text-sm text-zinc-400">{`${total} değerlendirme`}</Text>
      </View>

      <View className="mt-5 gap-2">
        {RATINGS.map((label, index) => ({ label, value: index + 1, count: ratings[index] }))
          .reverse()
          .map(({ label, value, count }) => (
            <View
              key={value}
              className="flex-row items-center gap-3"
              accessible
              accessibilityLabel={`${label}: ${count}`}
            >
              <Text className="w-20 text-sm text-zinc-400">{label}</Text>
              <View className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900">
                <View
                  className="h-2 rounded-full bg-blue-600"
                  style={{ width: `${(count / total) * 100}%` }}
                />
              </View>
              <Text className="w-8 text-right text-sm text-zinc-300">{count}</Text>
            </View>
          ))}
      </View>

      <Text className="mt-8 text-lg font-bold text-white" accessibilityRole="header">
        Yorumlar
      </Text>
      {comments.length ? (
        comments.map((item) => <Comment key={item.id} item={item} />)
      ) : (
        <Text className="mt-2 text-sm text-zinc-400">Yorum yazan olmadı.</Text>
      )}
    </>
  );
}

function Comment({ item }: { item: FeedbackResults["comments"][number] }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => removeFeedbackComment(item.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: feedbackKeys.all }),
  });

  return (
    <View className="border-b border-zinc-900 py-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm text-zinc-500">{RATINGS[item.rating - 1]}</Text>
        <Pressable
          onPress={() =>
            confirmDelete("Bu yorum silinsin mi? Puanı sayılmaya devam eder.", () => remove.mutate())
          }
          disabled={remove.isPending}
          hitSlop={8}
          className="tap"
          accessibilityRole="button"
          accessibilityLabel="Değerlendirme yorumunu sil"
        >
          <Ionicons name="trash-outline" size={16} color="#878791" />
        </Pressable>
      </View>
      <Text className="mt-1 text-[15px] leading-6 text-zinc-200">{item.comment}</Text>
      {remove.error ? (
        <Text className="mt-1 text-sm text-red-400">Silinemedi. Tekrar dene.</Text>
      ) : null}
    </View>
  );
}
