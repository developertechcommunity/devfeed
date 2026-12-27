import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { confirmDelete } from "@/lib/confirm";
import { countMyContent, deleteMyContent, eventKeys } from "@/lib/events";
import { feedbackKeys } from "@/lib/feedback";
import { emptyPhotoTrash } from "@/lib/photos";

// Etkinlikten ayrılan ya da çıkarılan kişi sohbeti göremiyor, yazdıklarını buradan silebiliyor
export function MyEventContent({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const queryKey = eventKeys.mine(eventId);
  const mine = useQuery({ queryKey, queryFn: () => countMyContent(eventId), staleTime: 0 });

  const remove = useMutation({
    mutationFn: () => deleteMyContent(eventId),
    onSuccess: () => {
      emptyPhotoTrash().catch(() => {});
      queryClient.removeQueries({ queryKey: feedbackKeys.mine(eventId) });
      return queryClient.invalidateQueries({ queryKey });
    },
  });

  if (!mine.data) return null;
  return (
    <View className="mt-8 border-t border-zinc-900 pt-6">
      <Text className="text-sm leading-5 text-zinc-400">
        {`Bu etkinlikte ${mine.data} paylaşımın duruyor: sohbette yazdıkların, soruların ve değerlendirmen.`}
      </Text>
      <Pressable
        onPress={() =>
          confirmDelete("Bu etkinlikte yazdıklarının hepsi silinsin mi?", () => remove.mutate())
        }
        disabled={remove.isPending}
        className="mt-3 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
        accessibilityRole="button"
      >
        <Text className="font-medium text-red-400">Yazdıklarımı sil</Text>
      </Pressable>
      {remove.error ? (
        <Text className="mt-2 text-sm text-red-400">Silinemedi. Tekrar dene.</Text>
      ) : null}
    </View>
  );
}
