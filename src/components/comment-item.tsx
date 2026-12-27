import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { ReportButton } from "@/components/report-button";
import { useAuth } from "@/lib/auth";
import { confirmDelete } from "@/lib/confirm";
import { supabase } from "@/lib/supabase";
import { timeAgo } from "@/lib/time";
import type { CommentWithAuthor } from "@/types/db";

type Props = {
  comment: CommentWithAuthor;
  onDeleted: () => unknown;
  // Blog yazısının altındaki yorumu organizatör de silebilir
  canManage?: boolean;
};

export function CommentItem({ comment, onDeleted, canManage = false }: Props) {
  const { user } = useAuth();
  const router = useRouter();

  const deleteComment = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("comments").delete().eq("id", comment.id);
      if (error) throw error;
    },
    onSuccess: onDeleted,
  });

  const isMine = user?.id === comment.author_id;
  const name = comment.author.display_name ?? comment.author.username;

  function openAuthor() {
    router.push({ pathname: "/user/[id]", params: { id: comment.author_id } });
  }

  return (
    <View className="flex-row gap-3 border-b border-zinc-900 px-4 py-3">
      <Pressable
        onPress={openAuthor}
        accessibilityLabel={`${name} profilini aç`}
        accessibilityRole="button"
      >
        <Avatar name={name} url={comment.author.avatar_url} size="sm" />
      </Pressable>

      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <Text
            className="shrink text-sm font-semibold text-white"
            numberOfLines={1}
            onPress={openAuthor}
            accessibilityRole="button"
          >
            {name}
          </Text>
          <Text className="text-sm text-zinc-500">·</Text>
          <Text className="text-sm text-zinc-500">{timeAgo(comment.created_at)}</Text>

          <View className="ml-auto flex-row items-center gap-5">
            {isMine || canManage ? (
              <Pressable
                onPress={() =>
                  confirmDelete("Bu yorum silinsin mi?", () => deleteComment.mutate())
                }
                disabled={deleteComment.isPending}
                hitSlop={8}
                className="tap"
                accessibilityRole="button"
                accessibilityLabel="Yorumu sil"
              >
                <Ionicons name="trash-outline" size={15} color="#878791" />
              </Pressable>
            ) : null}
            {isMine ? null : (
              <ReportButton
                kind="comment"
                targetId={comment.id}
                userId={comment.author_id}
                name={name}
              />
            )}
          </View>
        </View>

        <Text className="mt-0.5 text-[15px] leading-6 text-zinc-200">
          {comment.content}
        </Text>

        {deleteComment.error ? (
          <Text className="mt-1 text-sm text-red-400">Yorum silinemedi.</Text>
        ) : null}
      </View>
    </View>
  );
}
