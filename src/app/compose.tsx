import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Switch, Text, View } from "react-native";

import { PostForm, type PostValues } from "@/components/post-form";
import { useAuth } from "@/lib/auth";
import { eventKeys, fetchEvent } from "@/lib/events";
import { removePostPhotos, uploadPostPhotos, type PickedPhoto } from "@/lib/photos";
import { postKeys } from "@/lib/posts";
import { writeErrorMessage } from "@/lib/safety";
import { supabase } from "@/lib/supabase";

// eventId ile açılırsa gönderi o etkinliğin sohbetine, yoksa genel akışa gider
export default function ComposeScreen() {
  const { eventId } = useLocalSearchParams<{ eventId?: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isAnnouncement, setIsAnnouncement] = useState(false);

  const event = useQuery({
    queryKey: eventKeys.detail(eventId ?? ""),
    enabled: Boolean(eventId),
    queryFn: () => fetchEvent(eventId!),
  });

  async function createPost(values: PostValues, picked: PickedPhoto[]) {
    if (!user) throw new Error("Oturum bulunamadı.");

    const photos = await uploadPostPhotos(user.id, picked);
    const { error } = await supabase.rpc("create_post", {
      p_content: values.content,
      p_code_snippet: values.code_snippet,
      p_code_language: values.code_language,
      p_event_id: eventId ?? null,
      p_is_announcement: isAnnouncement,
      p_photos: photos,
    });
    if (error) {
      // Gönderi yazılmadıysa fotoğrafları depoda boşuna kalmasın
      await removePostPhotos(photos);
      throw new Error(writeErrorMessage(error, "Gönderi paylaşılamadı. Tekrar dene."));
    }

    queryClient.invalidateQueries({ queryKey: postKeys.all });
  }

  return (
    <PostForm
      submitLabel="Paylaş"
      allowPhotos
      note={
        eventId
          ? `${event.data?.title ?? "Etkinlik"}: yalnızca katılımcılar ve organizatörler görür`
          : undefined
      }
      extra={
        event.data?.can_manage ? (
          <View className="mt-4 flex-row items-center gap-3 rounded-xl border border-zinc-800 px-4 py-3">
            <View className="flex-1">
              <Text className="text-base text-white">Duyuru olarak paylaş</Text>
              <Text className="mt-0.5 text-sm text-zinc-500">
                Sohbetin üstünde durur, katılımcılara ayrıca bildirilir.
              </Text>
            </View>
            <Switch
              value={isAnnouncement}
              onValueChange={setIsAnnouncement}
              trackColor={{ true: "#2563eb", false: "#3f3f46" }}
              thumbColor="#fff"
              accessibilityLabel="Duyuru olarak paylaş"
            />
          </View>
        ) : undefined
      }
      onSubmit={createPost}
    />
  );
}
