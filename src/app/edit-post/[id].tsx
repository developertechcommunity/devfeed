import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadState } from "@/components/load-state";
import { PostForm, type PostValues } from "@/components/post-form";
import { ScreenHeader } from "@/components/screen-header";
import { useAuth } from "@/lib/auth";
import { fetchPost, postKeys, setPostContent } from "@/lib/posts";
import { writeErrorMessage } from "@/lib/safety";
import { supabase } from "@/lib/supabase";

export default function EditPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Listedeki eski kopya yerine güncel gönderi düzenlensin diye her açılışta yeniden okunuyor
  const post = useQuery({
    queryKey: [...postKeys.detail(id), "edit"],
    queryFn: () => fetchPost(id),
    staleTime: 0,
    gcTime: 0,
  });

  async function updatePost(values: PostValues) {
    // single(): izin yoksa Supabase hata vermeden sıfır satır günceller, onu da hataya çevirir
    const { error } = await supabase
      .from("posts")
      .update(values)
      .eq("id", id)
      .select("id")
      .single();
    if (error) throw new Error(writeErrorMessage(error, "Gönderi kaydedilemedi. Tekrar dene."));

    setPostContent(queryClient, id, values);
  }

  if (!post.isFetchedAfterMount || !post.data || post.data.author_id !== user?.id) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950">
        <ScreenHeader title="Gönderiyi düzenle" />
        <LoadState
          fill
          isLoading={!post.isFetchedAfterMount}
          error={post.error}
          errorText="Gönderi yüklenemedi."
          emptyText="Bu gönderi düzenlenemiyor."
          onRetry={() => post.refetch()}
        />
      </SafeAreaView>
    );
  }

  return <PostForm initial={post.data} submitLabel="Kaydet" onSubmit={updatePost} />;
}
