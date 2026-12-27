import { useMutation, useQuery } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { eventKeys, fetchEventCode } from "@/lib/events";
import { shareText, webLink } from "@/lib/share";
import type { EventRow } from "@/types/db";

// Kodu yalnızca organizatör okuyabildiği için bu kutu da yalnızca ona gösteriliyor
export function EventCode({ event }: { event: EventRow }) {
  const code = useQuery({
    queryKey: eventKeys.code(event.id),
    queryFn: () => fetchEventCode(event.id),
  });

  const share = useMutation({
    mutationFn: () => {
      const link = webLink(`/event/${event.id}`);
      const where = link
        ? `${link}\n\nBağlantıyı aç`
        : `DevFeed'de Etkinlikler'den "${event.title}" sayfasını aç`;
      return shareText(
        `${event.title} sohbeti DevFeed'de devam ediyor.\n\n${where} ve şu kodla katıl: ${code.data}`
      );
    },
  });

  if (!code.data) return null;

  return (
    <View className="mt-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <View className="flex-row items-center gap-3">
        <View className="flex-1">
          <Text className="text-sm text-zinc-400">Katılım kodu</Text>
          <Text className="mt-0.5 text-lg font-bold text-white" selectable>
            {code.data}
          </Text>
        </View>
        <Pressable
          onPress={() => share.mutate()}
          disabled={share.isPending}
          className="rounded-xl bg-blue-600 px-5 py-3 active:bg-blue-700"
          accessibilityRole="button"
        >
          <Text className="font-semibold text-white">Kodu paylaş</Text>
        </Pressable>
      </View>
      {share.data === "copied" ? (
        <Text className="mt-3 text-sm text-emerald-400">
          Davet metni kopyalandı, istediğin yere yapıştır.
        </Text>
      ) : null}
      {share.error ? (
        <Text className="mt-3 text-sm text-red-400">
          Paylaşma açılmadı. Kodu elle yazabilirsin.
        </Text>
      ) : null}
    </View>
  );
}
