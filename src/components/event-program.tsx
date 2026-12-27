import { useQuery } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { LoadState } from "@/components/load-state";
import { fetchProgram, isLive, programKeys, sessionTime } from "@/lib/program";
import { dayTitle } from "@/lib/time";
import { usePullToRefresh } from "@/lib/use-refresh";
import type { EventRow, SessionRow } from "@/types/db";

function useProgram(eventId: string) {
  const isFocused = useIsFocused();
  return useQuery({
    queryKey: programKeys.event(eventId),
    queryFn: () => fetchProgram(eventId),
    // "Şu an" yazısı ve soru sayıları etkinlik sırasında güncel kalsın
    refetchInterval: isFocused ? 60_000 : false,
  });
}

// Etkinliğin içindekiler için Program sekmesi
export function EventProgram({ event }: { event: EventRow }) {
  const router = useRouter();
  const program = useProgram(event.id);
  const pull = usePullToRefresh(program.refetch);

  return (
    <ScrollView
      contentContainerClassName="pb-8"
      refreshControl={<RefreshControl {...pull} tintColor="#60a5fa" />}
    >
      {event.can_manage ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/edit-session/[id]",
              params: { id: "new", eventId: event.id },
            })
          }
          className="mx-4 mt-4 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
          accessibilityRole="button"
        >
          <Text className="font-medium text-white">Oturum ekle</Text>
        </Pressable>
      ) : null}

      {program.data?.length ? (
        <SessionList sessions={program.data} />
      ) : (
        <LoadState
          isLoading={program.isLoading}
          error={program.error}
          errorText="Program yüklenemedi."
          emptyText="Program henüz eklenmedi."
          onRetry={() => program.refetch()}
        />
      )}
    </ScrollView>
  );
}

// Henüz katılmamış olanlar programı etkinliğin tanıtımında görür
export function ProgramPreview({ event }: { event: EventRow }) {
  const program = useProgram(event.id);
  if (!program.data?.length) return null;

  return (
    <View className="-mx-4 mt-6 border-t border-zinc-900 pt-5">
      <Text className="px-4 text-lg font-bold text-white" accessibilityRole="header">
        Program
      </Text>
      <SessionList sessions={program.data} />
    </View>
  );
}

function SessionList({ sessions }: { sessions: SessionRow[] }) {
  const dayOf = (session: SessionRow) => new Date(session.starts_at).toDateString();
  const isMultiDay = new Set(sessions.map(dayOf)).size > 1;

  return sessions.map((session, index) => (
    <View key={session.id}>
      {isMultiDay && (index === 0 || dayOf(session) !== dayOf(sessions[index - 1])) ? (
        <Text className="px-4 pb-1 pt-5 text-sm font-semibold text-zinc-400">
          {dayTitle(session.starts_at)}
        </Text>
      ) : null}
      <SessionItem session={session} />
    </View>
  ));
}

function SessionItem({ session }: { session: SessionRow }) {
  const router = useRouter();
  const { title, speakers, question_count } = session;

  return (
    <Pressable
      onPress={() => router.push({ pathname: "/session/[id]", params: { id: session.id } })}
      className="border-b border-zinc-900 px-4 py-4 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <View className="flex-row items-center gap-2">
        <Text className="text-sm font-semibold text-blue-400">{sessionTime(session)}</Text>
        {isLive(session) ? (
          <Text className="rounded-full bg-emerald-950 px-2 py-0.5 text-xs font-semibold text-emerald-400">
            Şu an
          </Text>
        ) : null}
      </View>
      <Text className="mt-1 text-base font-semibold text-white">{title}</Text>
      {speakers.length ? (
        <Text className="mt-0.5 text-sm text-zinc-400">
          {speakers.map((speaker) => speaker.name).join(", ")}
        </Text>
      ) : null}
      {question_count > 0 ? (
        <Text className="mt-1 text-sm text-zinc-500">{`${question_count} soru bekliyor`}</Text>
      ) : null}
    </Pressable>
  );
}
