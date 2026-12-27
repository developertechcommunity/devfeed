import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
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

import { CommentItem } from "@/components/comment-item";
import { LoadState } from "@/components/load-state";
import { useAuth } from "@/lib/auth";
import { addComment, commentKeys, fetchComments, type CommentTarget } from "@/lib/comments";
import { useDraft } from "@/lib/use-draft";
import { usePullToRefresh } from "@/lib/use-refresh";

const MAX_COMMENT = 1000;

type Props = {
  target: CommentTarget;
  // Yorumların üstündeki gönderi ya da yazı
  header: ReactElement;
  // Üstteki içeriği de yeniler
  onRefresh: () => Promise<unknown>;
  // Yorum eklenince 1, silinince -1
  onCountChange: (delta: number) => void;
  // Başkasının yorumunu da silebilir
  canManage?: boolean;
};

// Gönderinin ve blog yazısının altındaki yorumlar
export function CommentThread({ target, header, onRefresh, onCountChange, canManage }: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft, clearSent] = useDraft(`comment-${target.id}`);

  const comments = useQuery({
    queryKey: commentKeys.list(target.id),
    queryFn: () => fetchComments(target),
  });
  const pull = usePullToRefresh(() => Promise.all([onRefresh(), comments.refetch()]));

  const send = useMutation({
    mutationFn: (text: string) => addComment(target, user!.id, text),
    onSuccess: (_added, text) => {
      clearSent(text);
      onCountChange(1);
      return queryClient.invalidateQueries({ queryKey: commentKeys.list(target.id) });
    },
  });
  const canSend = draft.trim().length > 0 && !send.isPending;

  return (
    <KeyboardAvoidingView
      behavior="padding"
      className="flex-1"
    >
      <FlatList
        className="flex-1"
        data={comments.data}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <CommentItem
            comment={item}
            canManage={canManage}
            onDeleted={() => {
              onCountChange(-1);
              return queryClient.invalidateQueries({ queryKey: commentKeys.list(target.id) });
            }}
          />
        )}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl {...pull} tintColor="#60a5fa" />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <LoadState
            isLoading={comments.isLoading}
            error={comments.error}
            errorText="Yorumlar yüklenemedi."
            emptyText="Henüz yorum yok. İlk yorumu sen yaz."
            onRetry={() => comments.refetch()}
          />
        }
      />

      {send.error ? (
        <Text className="px-4 pb-2 text-sm text-red-400">{send.error.message}</Text>
      ) : null}

      <View className="flex-row items-end gap-3 border-t border-zinc-900 px-4 py-3">
        <TextInput
          className="max-h-32 flex-1 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-[15px] text-white"
          placeholder="Yorum yaz"
          placeholderTextColor="#878791"
          multiline
          value={draft}
          onChangeText={setDraft}
          maxLength={MAX_COMMENT}
          accessibilityLabel="Yorum yaz"
        />
        <Pressable
          onPress={() => send.mutate(draft)}
          disabled={!canSend}
          className={`h-10 w-10 items-center justify-center rounded-full ${
            canSend ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
          }`}
          accessibilityRole="button"
          accessibilityLabel="Yorumu gönder"
        >
          {send.isPending ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Ionicons name="arrow-up" size={20} color="#fff" />
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
