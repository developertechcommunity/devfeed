import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadState } from "@/components/load-state";
import { photoLabel, PrivatePhoto } from "@/components/post-photos";
import { ScreenHeader } from "@/components/screen-header";
import { fetchPost, findCachedPost, postKeys } from "@/lib/posts";

// Gönderinin fotoğrafları kırpılmadan, alt alta
export default function PhotosScreen() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const queryClient = useQueryClient();

  const post = useQuery({
    queryKey: postKeys.detail(postId),
    queryFn: () => fetchPost(postId),
    placeholderData: () => findCachedPost(queryClient, postId),
  });
  const name = post.data?.display_name ?? post.data?.username ?? "";

  return (
    <SafeAreaView className="flex-1 bg-black">
      <ScreenHeader title="Fotoğraflar" />
      {post.data?.photos.length ? (
        <ScrollView className="flex-1" contentContainerClassName="gap-3 pb-8" maximumZoomScale={4}>
          {post.data.photos.map((photo, index) => (
            <View
              key={photo.path}
              style={{ aspectRatio: photo.width / photo.height }}
              accessible
              accessibilityRole="image"
              accessibilityLabel={photoLabel(name, index, post.data!.photos.length)}
            >
              <PrivatePhoto photo={photo} fit="contain" />
            </View>
          ))}
        </ScrollView>
      ) : (
        <LoadState
          fill
          isLoading={post.isLoading}
          error={post.error}
          errorText="Fotoğraflar yüklenemedi."
          emptyText="Bu gönderi artık yok ya da sana açık değil."
          onRetry={() => post.refetch()}
        />
      )}
    </SafeAreaView>
  );
}
