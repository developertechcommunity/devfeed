import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { CommentThread } from "@/components/comment-thread";
import { LoadState } from "@/components/load-state";
import { PostCard } from "@/components/post-card";
import { ScreenHeader } from "@/components/screen-header";
import { changeCommentCount, fetchPost, findCachedPost, postKeys } from "@/lib/posts";
import { useGoBack } from "@/lib/use-go-back";

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack();
  const queryClient = useQueryClient();

  const post = useQuery({
    queryKey: postKeys.detail(id),
    queryFn: () => fetchPost(id),
    placeholderData: () => findCachedPost(queryClient, id),
  });

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title="Gönderi" />
      {post.data ? (
        <CommentThread
          target={{ column: "post_id", id }}
          header={<PostCard post={post.data} linkToDetail={false} onDeleted={goBack} />}
          onRefresh={post.refetch}
          onCountChange={(delta) => changeCommentCount(queryClient, id, delta)}
        />
      ) : (
        <LoadState
          fill
          isLoading={post.isLoading}
          error={post.error}
          errorText="Gönderi yüklenemedi."
          emptyText="Bu gönderi artık yok ya da sana açık değil."
          onRetry={() => post.refetch()}
        />
      )}
    </SafeAreaView>
  );
}
