import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  Pressable,
  RefreshControl,
  SectionList,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { EventCard } from "@/components/event-card";
import { LoadState } from "@/components/load-state";
import { useAuth } from "@/lib/auth";
import { eventKeys, fetchEvents, fetchManagedCommunities } from "@/lib/events";
import { usePullToRefresh, useRefreshOnFocus } from "@/lib/use-refresh";
import type { EventRow } from "@/types/db";

// Etkinlik başladıktan sonra o gün boyunca "yaklaşan"da kalsın
const DAY = 24 * 60 * 60 * 1000;

function toSections(events: EventRow[]) {
  const limit = Date.now() - DAY;
  const isUpcoming = (event: EventRow) => new Date(event.starts_at).getTime() > limit;

  return [
    // Liste yeniden eskiye geliyor; yaklaşanlarda en yakın tarih üstte olmalı
    { title: "Yaklaşan", data: events.filter(isUpcoming).reverse() },
    { title: "Geçmiş", data: events.filter((event) => !isUpcoming(event)) },
  ].filter((section) => section.data.length > 0);
}

export default function EventsScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const events = useQuery({ queryKey: eventKeys.list, queryFn: fetchEvents });
  const managed = useQuery({
    queryKey: eventKeys.communities,
    enabled: Boolean(user),
    queryFn: () => fetchManagedCommunities(user!.id),
  });
  const pull = usePullToRefresh(() => Promise.all([events.refetch(), managed.refetch()]));
  useRefreshOnFocus(eventKeys.list);

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <View className="flex-row items-center justify-between border-b border-zinc-900 px-4 py-3">
        <Text
          className="text-xl font-bold text-white"
          accessibilityRole="header">Etkinlikler</Text
        >
        {managed.data?.length ? (
          <Pressable
            onPress={() => router.push("/edit-event/new")}
            hitSlop={8}
            className="tap"
            accessibilityRole="button"
          >
            <Text className="font-semibold text-blue-400">Etkinlik ekle</Text>
          </Pressable>
        ) : null}
      </View>

      <SectionList
        contentContainerClassName="pb-6"
        sections={toSections(events.data ?? [])}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <EventCard event={item} />}
        renderSectionHeader={({ section }) => (
          <Text className="px-4 pt-5 text-sm font-semibold text-zinc-400">
            {section.title}
          </Text>
        )}
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl {...pull} tintColor="#60a5fa" />
        }
        ListEmptyComponent={
          <LoadState
            isLoading={events.isLoading}
            error={events.error}
            errorText="Etkinlikler yüklenemedi."
            emptyText="Henüz etkinlik yok."
            onRetry={() => events.refetch()}
          />
        }
      />
    </SafeAreaView>
  );
}
