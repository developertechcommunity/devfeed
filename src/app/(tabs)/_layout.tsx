import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { Tabs, usePathname } from "expo-router";

import { useAuth } from "@/lib/auth";
import { fetchUnreadCount, notificationKeys } from "@/lib/notifications";

export default function TabsLayout() {
  const { user } = useAuth();
  const pathname = usePathname();

  const unread = useQuery({
    queryKey: notificationKeys.unread,
    enabled: Boolean(user),
    queryFn: fetchUnreadCount,
    // Uygulama açıkken dakikada bir bakıyor
    refetchInterval: 60_000,
  });

  // Liste açıkken sayıyı tekrar göstermeye gerek yok
  const count = pathname === "/notifications" ? 0 : (unread.data ?? 0);
  const badge = count > 9 ? "9+" : count || undefined;

  // Oturum yokken sekmeler açılıp boşuna istek atmasın; giriş ekranına kök düzen götürüyor
  if (!user) return null;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#60a5fa",
        tabBarInactiveTintColor: "#878791",
        tabBarStyle: {
          backgroundColor: "#09090b",
          borderTopColor: "#27272a",
        },
        sceneStyle: { backgroundColor: "#09090b" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Akış",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: "Etkinlikler",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="calendar-outline" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: "Ara",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="search-outline" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Bildirimler",
          tabBarBadge: badge,
          tabBarBadgeStyle: { backgroundColor: "#2563eb", color: "#fff" },
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="notifications-outline" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profil",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
