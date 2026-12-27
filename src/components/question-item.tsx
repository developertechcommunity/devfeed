import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { ReportButton } from "@/components/report-button";
import { useAuth } from "@/lib/auth";
import { confirmDelete } from "@/lib/confirm";
import {
  deleteQuestion,
  programKeys,
  setQuestionAnswered,
  setQuestionVote,
} from "@/lib/program";
import { timeAgo } from "@/lib/time";
import type { QuestionRow } from "@/types/db";

type Props = { question: QuestionRow; sessionId: string; canManage: boolean };

export function QuestionItem({ question, sessionId, canManage }: Props) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const queryKey = programKeys.questions(sessionId);

  const { id, author_id, is_answered, voted_by_me, vote_count } = question;
  const isMine = user?.id === author_id;
  const canVote = !isMine && !is_answered;
  const name = question.display_name ?? question.username;

  // Sıra hemen değişmiyor, parmağın altından kaymasın; yenilenince yerine geçiyor
  function showVote(on: boolean) {
    queryClient.setQueryData<QuestionRow[]>(queryKey, (rows) =>
      rows?.map((row) =>
        row.id === id && row.voted_by_me !== on
          ? { ...row, voted_by_me: on, vote_count: row.vote_count + (on ? 1 : -1) }
          : row
      )
    );
  }

  const vote = useMutation({
    scope: { id: `vote-${id}` },
    mutationFn: (on: boolean) => setQuestionVote(id, user!.id, on),
    onMutate: async (on) => {
      await queryClient.cancelQueries({ queryKey });
      showVote(on);
    },
    onError: (_error, on) => {
      showVote(!on);
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const answer = useMutation({
    mutationFn: () => setQuestionAnswered(id, !is_answered),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: programKeys.all }),
  });

  const remove = useMutation({
    mutationFn: () => deleteQuestion(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: programKeys.all }),
  });

  return (
    <View className="flex-row gap-3 border-b border-zinc-900 px-4 py-4">
      <Pressable
        onPress={() => vote.mutate(!voted_by_me)}
        disabled={!canVote}
        className={`h-14 w-12 items-center justify-center rounded-xl border ${
          voted_by_me ? "border-blue-600 bg-blue-600" : "border-zinc-800"
        } ${canVote ? "active:bg-zinc-900" : ""}`}
        accessibilityRole="button"
        accessibilityLabel={
          canVote ? `${voted_by_me ? "Oyunu geri al" : "Oy ver"}, ${vote_count} oy` : `${vote_count} oy`
        }
        accessibilityState={{ selected: voted_by_me, disabled: !canVote }}
      >
        {canVote || voted_by_me ? (
          <Ionicons name="chevron-up" size={16} color={voted_by_me ? "#fff" : "#a1a1aa"} />
        ) : null}
        <Text className={`text-sm font-semibold ${voted_by_me ? "text-white" : "text-zinc-300"}`}>
          {vote_count}
        </Text>
      </Pressable>

      <View className="flex-1">
        <Text className={`text-[15px] leading-6 ${is_answered ? "text-zinc-400" : "text-zinc-100"}`}>
          {question.content}
        </Text>
        <View className="mt-1.5 flex-row items-center gap-1.5">
          <Text
            className="shrink text-sm text-zinc-500"
            numberOfLines={1}
            onPress={() => router.push({ pathname: "/user/[id]", params: { id: author_id } })}
            accessibilityRole="button"
            accessibilityLabel={`${name} profilini aç`}
          >
            {name}
          </Text>
          <Text className="text-sm text-zinc-500">{`· ${timeAgo(question.created_at)}`}</Text>
          {is_answered ? (
            <Text className="text-sm font-semibold text-emerald-400">Yanıtlandı</Text>
          ) : null}

          <View className="ml-auto flex-row gap-5">
            {canManage ? (
              <Pressable
                onPress={() => answer.mutate()}
                disabled={answer.isPending}
                hitSlop={8}
                className="tap"
                accessibilityRole="button"
                accessibilityLabel={
                  is_answered ? "Yanıtlandı işaretini kaldır" : "Yanıtlandı olarak işaretle"
                }
              >
                <Ionicons
                  name={is_answered ? "checkmark-circle" : "checkmark-circle-outline"}
                  size={19}
                  color={is_answered ? "#34d399" : "#878791"}
                />
              </Pressable>
            ) : null}
            {isMine || canManage ? (
              <Pressable
                onPress={() => confirmDelete("Bu soru silinsin mi?", () => remove.mutate())}
                disabled={remove.isPending}
                hitSlop={8}
                className="tap"
                accessibilityRole="button"
                accessibilityLabel="Soruyu sil"
              >
                <Ionicons name="trash-outline" size={17} color="#878791" />
              </Pressable>
            ) : (
              <ReportButton kind="question" targetId={id} userId={author_id} name={name} />
            )}
          </View>
        </View>
        {vote.error || answer.error || remove.error ? (
          <Text className="mt-1 text-sm text-red-400">İşlem yapılamadı. Tekrar dene.</Text>
        ) : null}
      </View>
    </View>
  );
}
