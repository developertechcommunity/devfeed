import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { CodeBlock } from "@/components/code-block";
import { PostPhotos } from "@/components/post-photos";
import { ReportButton } from "@/components/report-button";
import { useAuth } from "@/lib/auth";
import { confirmDelete } from "@/lib/confirm";
import { emptyPhotoTrash } from "@/lib/photos";
import {
  postKeys,
  removePost,
  savePost,
  setAnnouncement,
  setPostLiked,
  setPostSaved,
} from "@/lib/posts";
import { writeErrorMessage } from "@/lib/safety";
import { supabase } from "@/lib/supabase";
import { timeAgo } from "@/lib/time";
import type { FeedRow } from "@/types/db";

type Props = {
  post: FeedRow;
  // Detay ekranında kart kendine tekrar bağlantı vermesin
  linkToDetail?: boolean;
  onDeleted?: () => void;
  showEvent?: boolean;
  // Organizatör etkinlik sayfasında gönderisini duyuru yapabilir ya da duyuruyu kaldırabilir
  canManageEvent?: boolean;
};

export function PostCard({
  post,
  linkToDetail = true,
  onDeleted,
  showEvent = true,
  canManageEvent = false,
}: Props) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const toggleLike = useMutation({
    // Aynı gönderiye art arda basılırsa istekler sırayla gitsin
    scope: { id: `like-${post.id}` },
    mutationFn: async (liked: boolean) => {
      if (!user) throw new Error("Oturum bulunamadı.");

      if (liked) {
        const { error } = await supabase
          .from("likes")
          .insert({ post_id: post.id, user_id: user.id });
        // 23505: başka bir cihazdan zaten beğenilmiş, istenen durum bu
        if (error && error.code !== "23505") throw error;
      } else {
        const { error } = await supabase
          .from("likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", user.id);
        if (error) throw error;
      }
    },
    // Beğeni anlık hissedilmeli: sunucuyu beklemeden ekranı güncelle
    onMutate: async (liked) => {
      await queryClient.cancelQueries({ queryKey: postKeys.all });
      setPostLiked(queryClient, post.id, liked);
    },
    onError: (_err, liked) => {
      // İstek başarısız olduysa eski haline döndür, doğrusunu da sunucudan al
      setPostLiked(queryClient, post.id, !liked);
      queryClient.invalidateQueries({ queryKey: postKeys.all });
    },
  });

  const toggleSaved = useMutation({
    scope: { id: `save-${post.id}` },
    mutationFn: (on: boolean) => savePost(post.id, user!.id, on),
    onMutate: async (on) => {
      await queryClient.cancelQueries({ queryKey: postKeys.all });
      setPostSaved(queryClient, post.id, on ? new Date().toISOString() : null);
      return post.saved_at;
    },
    onError: (_err, _on, before) => {
      setPostSaved(queryClient, post.id, before ?? null);
      queryClient.invalidateQueries({ queryKey: postKeys.all });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.saved }),
  });

  const deletePost = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("posts").delete().eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => {
      removePost(queryClient, post.id);
      if (post.photos.length) emptyPhotoTrash().catch(() => {});
      onDeleted?.();
    },
  });

  const toggleAnnouncement = useMutation({
    mutationFn: () => setAnnouncement(post.id, !post.is_announcement),
    // Gönderi sohbetle duyurular arasında yer değiştiriyor, ikisi de yeniden okunmalı
    onSuccess: () => queryClient.invalidateQueries({ queryKey: postKeys.all }),
  });

  const name = post.display_name ?? post.username;
  const isMine = user?.id === post.author_id;
  // Sunucudaki kuralla aynı: başkasının gönderisi duyuru yapılamaz, ama kaldırılabilir
  const canToggleAnnouncement = canManageEvent && (post.is_announcement || isMine);

  function openAuthor() {
    router.push({ pathname: "/user/[id]", params: { id: post.author_id } });
  }

  function openDetail() {
    router.push({ pathname: "/post/[id]", params: { id: post.id } });
  }

  return (
    <Pressable
      onPress={openDetail}
      disabled={!linkToDetail}
      className="border-b border-zinc-900 px-4 py-4"
      accessible={false}
    >
      <View className="flex-row gap-3">
        <Pressable
          onPress={openAuthor}
          accessibilityLabel={`${name} profilini aç`}
          accessibilityRole="button"
        >
          <Avatar name={name} url={post.avatar_url} />
        </Pressable>

        <View className="flex-1">
          <View className="flex-row items-center gap-1.5">
            <Pressable
              onPress={openAuthor}
              className="shrink flex-row items-center gap-1.5"
              accessibilityRole="button"
            >
              <Text className="shrink font-semibold text-white" numberOfLines={1}>
                {name}
              </Text>
              <Text className="shrink text-sm text-zinc-500" numberOfLines={1}>
                @{post.username}
              </Text>
            </Pressable>
            <Text className="text-sm text-zinc-500">·</Text>
            <Text className="text-sm text-zinc-500">{timeAgo(post.created_at)}</Text>
            {post.edited_at ? (
              <Text className="text-sm text-zinc-500">düzenlendi</Text>
            ) : null}
          </View>

          {post.is_announcement ? (
            <View className="mt-0.5 flex-row items-center gap-1">
              <Ionicons name="megaphone-outline" size={13} color="#60a5fa" />
              <Text className="text-sm font-semibold text-blue-400">Duyuru</Text>
            </View>
          ) : null}

          {showEvent && post.event_id ? (
            <Pressable
              onPress={() =>
                router.push({ pathname: "/event/[id]", params: { id: post.event_id! } })
              }
              className="tap mt-0.5 flex-row items-center gap-1 self-start"
              hitSlop={4}
              accessibilityRole="button"
            >
              <Ionicons name="calendar-outline" size={13} color="#60a5fa" />
              <Text className="shrink text-sm text-blue-400" numberOfLines={1}>
                {post.event_title}
              </Text>
            </Pressable>
          ) : null}

          <Text className="mt-1 text-[15px] leading-6 text-zinc-100">
            {post.content}
          </Text>

          {post.code_snippet ? (
            <CodeBlock code={post.code_snippet} language={post.code_language} />
          ) : null}
          <PostPhotos postId={post.id} photos={post.photos} authorName={name} />

          <View className="mt-3 flex-row gap-6">
            <Pressable
              onPress={() => toggleLike.mutate(!post.liked_by_me)}
              className="tap flex-row items-center gap-1.5"
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={post.liked_by_me ? "Beğeniyi geri al" : "Beğen"}
            >
              <Ionicons
                name={post.liked_by_me ? "heart" : "heart-outline"}
                size={18}
                color={post.liked_by_me ? "#f43f5e" : "#878791"}
              />
              <Text
                className={`text-sm ${
                  post.liked_by_me ? "text-rose-500" : "text-zinc-500"
                }`}
              >
                {post.like_count > 0 ? post.like_count : ""}
              </Text>
            </Pressable>

            <Pressable
              onPress={openDetail}
              disabled={!linkToDetail}
              className="tap flex-row items-center gap-1.5"
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Yorumlar"
            >
              <Ionicons name="chatbubble-outline" size={17} color="#878791" />
              <Text className="text-sm text-zinc-500">
                {post.comment_count > 0 ? post.comment_count : ""}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => toggleSaved.mutate(!post.saved_at)}
              hitSlop={8}
              className="tap"
              accessibilityRole="button"
              accessibilityLabel={post.saved_at ? "Kaydedilenlerden çıkar" : "Kaydet"}
            >
              <Ionicons
                name={post.saved_at ? "bookmark" : "bookmark-outline"}
                size={17}
                color={post.saved_at ? "#60a5fa" : "#878791"}
              />
            </Pressable>

            {canToggleAnnouncement ? (
              <Pressable
                onPress={() => toggleAnnouncement.mutate()}
                disabled={toggleAnnouncement.isPending}
                hitSlop={8}
                className="tap"
                accessibilityRole="button"
                accessibilityLabel={
                  post.is_announcement ? "Duyuruyu kaldır" : "Duyuru yap"
                }
              >
                <Ionicons
                  name={post.is_announcement ? "megaphone" : "megaphone-outline"}
                  size={17}
                  color={post.is_announcement ? "#60a5fa" : "#878791"}
                />
              </Pressable>
            ) : null}

            {isMine ? (
              <View className="ml-auto flex-row gap-5">
                <Pressable
                  onPress={() =>
                    router.push({ pathname: "/edit-post/[id]", params: { id: post.id } })
                  }
                  hitSlop={8}
                  className="tap"
                  accessibilityRole="button"
                  accessibilityLabel="Gönderiyi düzenle"
                >
                  <Ionicons name="pencil-outline" size={17} color="#878791" />
                </Pressable>
                <Pressable
                  onPress={() =>
                    confirmDelete("Bu gönderi silinsin mi?", () => deletePost.mutate())
                  }
                  disabled={deletePost.isPending}
                  hitSlop={8}
                  className="tap"
                  accessibilityRole="button"
                  accessibilityLabel="Gönderiyi sil"
                >
                  <Ionicons name="trash-outline" size={17} color="#878791" />
                </Pressable>
              </View>
            ) : (
              <ReportButton
                kind="post"
                targetId={post.id}
                userId={post.author_id}
                name={name}
              />
            )}
          </View>

          {toggleLike.error || toggleSaved.error ? (
            <Text className="mt-2 text-sm text-red-400">
              {writeErrorMessage((toggleLike.error ?? toggleSaved.error)!, "İşlem yapılamadı. Tekrar dene.")}
            </Text>
          ) : null}
          {deletePost.error ? (
            <Text className="mt-2 text-sm text-red-400">Gönderi silinemedi.</Text>
          ) : null}
          {toggleAnnouncement.error ? (
            <Text className="mt-2 text-sm text-red-400">
              Duyuru değiştirilemedi. Tekrar dene.
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
