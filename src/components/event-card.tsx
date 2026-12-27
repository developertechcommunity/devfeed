import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { formatEventDate } from "@/lib/event-date";
import type { EventRow } from "@/types/db";

export function EventCard({ event }: { event: EventRow }) {
  const router = useRouter();

  return (
    <Pressable
      onPress={() => router.push({ pathname: "/event/[id]", params: { id: event.id } })}
      className="mx-4 mt-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 active:bg-zinc-800"
      accessibilityRole="button"
    >
      <View className="flex-row items-start justify-between gap-3">
        <Text className="flex-1 text-lg font-bold text-white">{event.title}</Text>
        {event.joined_by_me ? (
          <View className="rounded-full bg-emerald-950 px-2.5 py-1">
            <Text className="text-xs font-semibold text-emerald-400">Katıldın</Text>
          </View>
        ) : null}
      </View>
      <Text className="mt-1 text-sm text-zinc-500">{event.community_name}</Text>
      <EventFacts event={event} />
    </Pressable>
  );
}

// Tarih, yer ve katılımcı sayısı; kart ve etkinlik sayfası aynı satırları kullanıyor
export function EventFacts({ event }: { event: EventRow }) {
  return (
    <View className="mt-3 gap-1.5">
      <Fact icon="calendar-outline" text={formatEventDate(event.starts_at)} />
      {event.venue ? <Fact icon="location-outline" text={event.venue} /> : null}
      <Fact
        icon="people-outline"
        text={
          event.attendee_count > 0
            ? `${event.attendee_count} katılımcı`
            : "Henüz katılan yok"
        }
      />
    </View>
  );
}

function Fact({
  icon,
  text,
}: {
  icon: "calendar-outline" | "location-outline" | "people-outline";
  text: string;
}) {
  return (
    <View className="flex-row items-center gap-2">
      <Ionicons name={icon} size={16} color="#878791" />
      <Text className="flex-1 text-sm text-zinc-300">{text}</Text>
    </View>
  );
}
