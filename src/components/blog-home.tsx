import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { BlogList } from "@/components/blog-list";
import { useAuth } from "@/lib/auth";
import { eventKeys, fetchManagedCommunities } from "@/lib/events";

// Yayınlanan yazılar; organizatörde üstte yazma ve taslak düğmeleri de var
export function BlogHome() {
  const { user } = useAuth();
  const router = useRouter();
  const managed = useQuery({
    queryKey: eventKeys.communities,
    enabled: Boolean(user),
    queryFn: () => fetchManagedCommunities(user!.id),
    staleTime: 0,
  });

  return (
    <BlogList
      list="published"
      emptyText="Henüz yazı yok."
      header={
        user && managed.data?.length ? (
          <View className="flex-row gap-3 border-b border-zinc-900 px-4 py-4">
            <HeaderButton
              title="Yazı yaz"
              onPress={() => router.push({ pathname: "/edit-blog/[id]", params: { id: "new" } })}
            />
            <HeaderButton title="Taslaklar" onPress={() => router.push("/drafts")} />
          </View>
        ) : undefined
      }
    />
  );
}

function HeaderButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-1 items-center rounded-xl border border-zinc-800 py-3 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className="font-medium text-white">{title}</Text>
    </Pressable>
  );
}
