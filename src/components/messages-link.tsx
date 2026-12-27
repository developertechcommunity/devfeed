import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { fetchUnreadConversations, messageKeys } from "@/lib/messages";

// Mesajlara giden simge, okunmamış konuşma sayısıyla
export function MessagesLink() {
  const unread = useQuery({
    queryKey: messageKeys.unread,
    queryFn: fetchUnreadConversations,
    refetchInterval: 60_000,
  });
  const count = unread.data ?? 0;

  return (
    <Link href="/messages" asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={count ? `Mesajlar, ${count} okunmamış` : "Mesajlar"}
        className="-m-2 p-2"
      >
        <Ionicons name="chatbubbles-outline" size={24} color="#60a5fa" />
        {count ? (
          <View className="absolute -right-2 -top-1.5 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-blue-600 px-1">
            <Text className="text-[11px] font-semibold text-white">
              {count > 9 ? "9+" : count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Link>
  );
}
