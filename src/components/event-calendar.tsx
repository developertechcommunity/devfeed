import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Pressable, Text } from "react-native";

import { addToCalendar, opensFile } from "@/lib/calendar";
import { fetchProgram, programKeys } from "@/lib/program";
import type { EventRow } from "@/types/db";

// Yaklaşan etkinliği üyenin kendi takvimine kaydeder
export function EventCalendar({ event }: { event: EventRow }) {
  // Bitiş saati programdan çıkıyor; yüklenmediyse düğme beklemiyor
  const program = useQuery({
    queryKey: programKeys.event(event.id),
    queryFn: () => fetchProgram(event.id),
  });
  const add = useMutation({ mutationFn: () => addToCalendar(event, program.data ?? []) });

  if (new Date(event.starts_at).getTime() < Date.now()) return null;
  return (
    <>
      <Pressable
        onPress={() => add.mutate()}
        disabled={add.isPending}
        className="mt-4 flex-row items-center gap-2 self-start rounded-xl border border-zinc-800 px-4 py-2.5 active:bg-zinc-900"
        accessibilityRole="button"
      >
        <Ionicons name="calendar-outline" size={16} color="#60a5fa" />
        <Text className="font-medium text-white">Takvime ekle</Text>
      </Pressable>
      {add.error ? (
        <Text className="mt-2 text-sm text-red-400">Takvim açılamadı. Tekrar dene.</Text>
      ) : add.isSuccess && opensFile ? (
        <Text className="mt-2 text-sm text-zinc-400">
          Takvim dosyası indi. Kendiliğinden açılmazsa indirilenlerden aç.
        </Text>
      ) : null}
    </>
  );
}
