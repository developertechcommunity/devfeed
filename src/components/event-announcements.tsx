import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { PostCard } from "@/components/post-card";
import { CHAT_REFRESH, fetchAnnouncements, postKeys } from "@/lib/posts";
import type { EventRow } from "@/types/db";

// Eskileri sohbeti aşağı itmesin diye önce yalnızca en yeni ikisi açık
const COLLAPSED_COUNT = 2;

export function EventAnnouncements({ event }: { event: EventRow }) {
  const isFocused = useIsFocused();
  const [showAll, setShowAll] = useState(false);

  const announcements = useQuery({
    queryKey: postKeys.announcements(event.id),
    queryFn: () => fetchAnnouncements(event.id),
    refetchInterval: isFocused ? CHAT_REFRESH : false,
  });

  if (announcements.error) {
    return (
      <Text
        onPress={() => announcements.refetch()}
        className="border-b border-zinc-900 px-4 py-3 text-sm text-blue-400"
        accessibilityRole="button"
      >
        Duyurular yüklenemedi. Tekrar dene
      </Text>
    );
  }

  const all = announcements.data ?? [];
  const shown = showAll ? all : all.slice(0, COLLAPSED_COUNT);
  if (all.length === 0) return null;

  return (
    <View className="bg-zinc-900">
      {shown.map((post) => (
        <View key={post.id} className="border-b border-zinc-800">
          <PostCard post={post} showEvent={false} canManageEvent={event.can_manage} />
        </View>
      ))}
      {all.length > shown.length ? (
        <Pressable
          onPress={() => setShowAll(true)}
          className="items-center border-b border-zinc-800 py-3"
          accessibilityRole="button"
        >
          <Text className="text-sm text-blue-400">
            Önceki duyurular ({all.length - shown.length})
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
