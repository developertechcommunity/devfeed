import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pressable, Text } from "react-native";

import { useAuth } from "@/lib/auth";
import { messageKeys } from "@/lib/messages";
import { postKeys } from "@/lib/posts";
import { profileKeys, type FollowInfo } from "@/lib/profiles";
import { writeErrorMessage } from "@/lib/safety";
import { supabase } from "@/lib/supabase";

type Props = {
  userId: string;
  followed: boolean;
};

export function FollowButton({ userId, followed }: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = profileKeys.follow(userId);

  function setFollowed(next: boolean) {
    queryClient.setQueryData<FollowInfo>(queryKey, (info) =>
      !info || info.followedByMe === next
        ? info
        : {
            ...info,
            followedByMe: next,
            followers: info.followers + (next ? 1 : -1),
          }
    );
  }

  const toggleFollow = useMutation({
    scope: { id: `follow-${userId}` },
    mutationFn: async (next: boolean) => {
      if (!user) throw new Error("Oturum bulunamadı.");

      if (next) {
        const { error } = await supabase
          .from("follows")
          .insert({ follower_id: user.id, following_id: userId });
        // 23505: zaten takip ediliyor, istenen durum bu
        if (error && error.code !== "23505") throw error;
      } else {
        const { error } = await supabase
          .from("follows")
          .delete()
          .eq("follower_id", user.id)
          .eq("following_id", userId);
        if (error) throw error;
      }
    },
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey });
      setFollowed(next);
    },
    onError: (_err, next) => setFollowed(!next),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: postKeys.following });
      queryClient.invalidateQueries({
        queryKey: profileKeys.followList(userId, "followers"),
      });
      // Karşılıklı takip mesaj yazmaya yetiyor
      queryClient.invalidateQueries({ queryKey: messageKeys.status(userId) });
      // Kendi profilindeki "takip" sayısı da değişti
      if (user) {
        queryClient.invalidateQueries({ queryKey: profileKeys.follow(user.id) });
      }
    },
  });

  return (
    <>
      <Pressable
        onPress={() => toggleFollow.mutate(!followed)}
        className={`mt-6 items-center rounded-xl py-3.5 ${
          followed
            ? "border border-zinc-800 active:bg-zinc-900"
            : "bg-blue-600 active:bg-blue-700"
        }`}
        accessibilityRole="button"
      >
        <Text className={`font-semibold ${followed ? "text-zinc-300" : "text-white"}`}>
          {followed ? "Takibi bırak" : "Takip et"}
        </Text>
      </Pressable>
      {toggleFollow.error ? (
        <Text className="mt-2 text-sm text-red-400">
          {writeErrorMessage(toggleFollow.error, "İşlem yapılamadı. Tekrar dene.")}
        </Text>
      ) : null}
    </>
  );
}
