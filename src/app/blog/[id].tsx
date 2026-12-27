import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ArticleBody } from "@/components/article-body";
import { CommentThread } from "@/components/comment-thread";
import { JoinInvite } from "@/components/join-invite";
import { LoadState } from "@/components/load-state";
import { PrivatePhoto } from "@/components/post-photos";
import { ScreenHeader } from "@/components/screen-header";
import { useAuth } from "@/lib/auth";
import {
  BLOG_COVERS,
  blogKeys,
  fetchBlogPost,
  likeBlogPost,
  markBlogPostSaved,
  patchBlogPost,
} from "@/lib/blog";
import { readingMinutes } from "@/lib/markdown";
import { shareText, webLink } from "@/lib/share";
import { longDate } from "@/lib/time";
import { useWebPage } from "@/lib/web-page";
import type { BlogRow } from "@/types/db";

// Hesabı olmayanlara da açık. Yorumların yerinde onlara davet görünüyor: üyelerin adı
// topluluğun dışına çıkmıyor.
export default function BlogPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const post = useQuery({
    queryKey: blogKeys.post(id, user?.id),
    enabled: !loading,
    queryFn: () => fetchBlogPost(id),
  });
  useWebPage(post.data?.title, post.data?.summary);

  // Taslak bağlantısını yalnızca organizatör açabiliyor
  const isDraft = post.data?.published_at === null;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title={isDraft ? "Taslak" : "Blog"} backTo="/blog">
        {post.data?.can_manage ? (
          <Pressable
            onPress={() => router.push({ pathname: "/edit-blog/[id]", params: { id } })}
            hitSlop={8}
            className="tap"
            accessibilityRole="button"
            accessibilityLabel="Yazıyı düzenle"
          >
            <Ionicons name="pencil-outline" size={20} color="#878791" />
          </Pressable>
        ) : null}
      </ScreenHeader>

      {!post.data ? (
        <LoadState
          fill
          isLoading={post.isPending}
          error={post.error}
          errorText="Yazı yüklenemedi."
          emptyText="Bu yazı artık yok ya da yayında değil."
          onRetry={() => post.refetch()}
        />
      ) : user && !isDraft ? (
        <CommentThread
          target={{ column: "blog_post_id", id }}
          header={<Article post={post.data} />}
          onRefresh={post.refetch}
          onCountChange={(delta) =>
            patchBlogPost(queryClient, id, (row) => ({
              ...row,
              comment_count: Math.max(0, row.comment_count + delta),
            }))
          }
          canManage={post.data.can_manage}
        />
      ) : (
        <ScrollView>
          <Article post={post.data} />
          {user ? null : <JoinInvite />}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Article({ post }: { post: BlogRow }) {
  const { user } = useAuth();
  const { title, cover, community_name, published_at, edited_at } = post;
  const body = post.body ?? "";

  return (
    <View className="border-b border-zinc-900 px-4 pb-6 pt-5">
      {cover ? (
        <View
          className="mb-5 overflow-hidden rounded-xl bg-zinc-900"
          style={{ aspectRatio: Math.min(2.5, Math.max(1, cover.width / cover.height)) }}
        >
          <PrivatePhoto photo={cover} fit="cover" bucket={BLOG_COVERS} />
        </View>
      ) : null}

      <Text className="text-3xl font-bold leading-10 text-white" accessibilityRole="header">
        {title}
      </Text>
      <Text className="mt-3 text-sm font-semibold text-blue-400">{community_name}</Text>
      <Text className="mt-0.5 text-sm text-zinc-500">
        {[
          published_at ? longDate(published_at) : "Yayında değil",
          `${readingMinutes(body)} dk okuma`,
          edited_at ? "güncellendi" : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {post.can_manage ? (
        <Text className="mt-0.5 text-sm text-zinc-500">
          {`Yazan: ${post.writer_name ?? "Silinmiş hesap"}. Bunu yalnızca organizatörler görür.`}
        </Text>
      ) : null}

      <View className="mt-2">
        <ArticleBody source={body} />
      </View>

      {published_at ? <Actions post={post} userId={user?.id} /> : null}
    </View>
  );
}

function Actions({ post, userId }: { post: BlogRow; userId?: string }) {
  const queryClient = useQueryClient();
  const { id, title, liked_by_me, like_count, comment_count, saved_at } = post;
  const link = webLink(`/blog/${id}`);

  function showLike(on: boolean) {
    patchBlogPost(queryClient, id, (row) =>
      row.liked_by_me === on
        ? row
        : { ...row, liked_by_me: on, like_count: row.like_count + (on ? 1 : -1) }
    );
  }
  const showSaved = (savedAt: string | null) =>
    patchBlogPost(queryClient, id, (row) => ({ ...row, saved_at: savedAt }));

  const like = useMutation({
    scope: { id: `blog-like-${id}` },
    mutationFn: (on: boolean) => likeBlogPost(id, userId!, on),
    onMutate: async (on) => {
      await queryClient.cancelQueries({ queryKey: blogKeys.all });
      showLike(on);
    },
    onError: (_error, on) => {
      showLike(!on);
      queryClient.invalidateQueries({ queryKey: blogKeys.post(id, userId) });
    },
  });

  const save = useMutation({
    scope: { id: `blog-save-${id}` },
    mutationFn: (on: boolean) => markBlogPostSaved(id, userId!, on),
    onMutate: async (on) => {
      await queryClient.cancelQueries({ queryKey: blogKeys.all });
      showSaved(on ? new Date().toISOString() : null);
      return saved_at;
    },
    onError: (_error, _on, before) => showSaved(before ?? null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: blogKeys.list("saved", userId) }),
  });

  const share = useMutation({ mutationFn: () => shareText(`${title}\n${link}`) });

  if (!userId && !link) return null;
  return (
    <View className="mt-7 flex-row items-center gap-6">
      {userId ? (
        <>
          <Pressable
            onPress={() => like.mutate(!liked_by_me)}
            className="tap flex-row items-center gap-1.5"
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={liked_by_me ? "Beğeniyi geri al" : "Beğen"}
          >
            <Ionicons
              name={liked_by_me ? "heart" : "heart-outline"}
              size={21}
              color={liked_by_me ? "#f43f5e" : "#878791"}
            />
            <Text className={`text-sm ${liked_by_me ? "text-rose-500" : "text-zinc-500"}`}>
              {like_count > 0 ? like_count : ""}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => save.mutate(!saved_at)}
            hitSlop={8}
            className="tap"
            accessibilityRole="button"
            accessibilityLabel={saved_at ? "Kaydedilenlerden çıkar" : "Kaydet"}
          >
            <Ionicons
              name={saved_at ? "bookmark" : "bookmark-outline"}
              size={20}
              color={saved_at ? "#60a5fa" : "#878791"}
            />
          </Pressable>
        </>
      ) : null}
      {link ? (
        <Text
          onPress={() => share.mutate()}
          className="text-sm font-semibold text-blue-400"
          accessibilityRole="button"
        >
          {share.error
            ? "Paylaşılamadı, tekrar dene"
            : share.data === "copied"
              ? "Bağlantı kopyalandı"
              : "Paylaş"}
        </Text>
      ) : null}
      {userId ? (
        <Text className="ml-auto text-sm text-zinc-500">
          {comment_count > 0 ? `${comment_count} yorum` : ""}
        </Text>
      ) : null}
    </View>
  );
}
