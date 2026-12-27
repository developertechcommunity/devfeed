import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text } from "react-native";

import { feedbackKeys, fetchMyFeedback } from "@/lib/feedback";
import type { EventRow } from "@/types/db";

// Etkinlik başlayınca katılana değerlendirme, organizatöre sonuçlar
export function EventFeedback({ event }: { event: EventRow }) {
  const router = useRouter();
  const hasStarted = new Date(event.starts_at).getTime() <= Date.now();
  const canRate = event.joined_by_me && !event.can_manage;

  const mine = useQuery({
    queryKey: feedbackKeys.mine(event.id),
    enabled: hasStarted && canRate,
    queryFn: () => fetchMyFeedback(event.id),
  });

  if (!hasStarted || !(canRate || event.can_manage)) return null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/feedback/[id]", params: { id: event.id } })}
      className="mt-3 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className="font-medium text-white">
        {event.can_manage
          ? "Değerlendirmeler"
          : mine.data
            ? "Değerlendirmeni değiştir"
            : "Etkinliği değerlendir"}
      </Text>
    </Pressable>
  );
}
