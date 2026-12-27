import "../global.css";

import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Stack,
  usePathname,
  useRouter,
  useSegments,
  type ErrorBoundaryProps,
  type Href,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";

import { AuthProvider, useAuth } from "@/lib/auth";
import { emptyPhotoTrash } from "@/lib/photos";
import { useSearchEngines } from "@/lib/web-page";
import { clearDrafts } from "@/lib/use-draft";
import { afterSignIn, needsWelcome } from "@/lib/welcome";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Mobilde ağ her zaman güvenilir değil, iki deneme yeterli
      retry: 2,
      staleTime: 30_000,
    },
  },
});

// Tarayıcıda sekmeye dönünce eski veri kendiliğinden yenileniyor, telefonda bunu söylemek gerekiyor
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));
}

function RootNavigator() {
  const { session, loading } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();
  const userId = session?.user.id;
  useSearchEngines(pathname);

  // Çıkış yapanın kaldığı sayfa sonraki girişte açılmasın, başkası girebilir
  const hadSession = useRef(false);

  useEffect(() => {
    if (loading) return;

    const screen: string | undefined = segments[0];
    const inAuthGroup = screen === "(auth)";
    // Kurallar ve gizlilik metni kayıttan önce de okunabilmeli, blog herkese açık
    const isPublic =
      inAuthGroup || screen === "rules" || screen === "privacy" || screen === "blog";

    if (session) hadSession.current = true;
    const welcome = session !== null && needsWelcome(session.user);

    if (!session && !isPublic) {
      // Etkinlik ya da gönderi bağlantısıyla gelen, girişten sonra oraya dönsün
      if (!hadSession.current && screen !== "welcome") afterSignIn.set(pathname);
      router.replace("/login");
    } else if (welcome && (inAuthGroup || !isPublic) && screen !== "welcome") {
      if (!isPublic && pathname !== "/") afterSignIn.set(pathname);
      router.replace("/welcome");
    } else if (session && (inAuthGroup || (screen === "welcome" && !welcome))) {
      // Blogdan girişe geçende geri düğmesi girişten önceki sayfalara dönmesin
      if (router.canDismiss()) router.dismissAll();
      router.replace((afterSignIn.peek() ?? "/") as Href);
    } else if (session && !welcome) {
      // Varılacak sayfa açıldı
      afterSignIn.clear();
    }

    SplashScreen.hideAsync();
  }, [session, loading, segments, pathname, router]);

  // Önceki silme sırasında depoda kalmış fotoğraf varsa temizle
  useEffect(() => {
    if (userId) emptyPhotoTrash().catch(() => {});
  }, [userId]);

  // Hesap değişince önceki hesabın verisi bellekte kalmasın
  useEffect(() => {
    if (!userId) return;
    return () => {
      queryClient.clear();
      clearDrafts();
    };
  }, [userId]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#09090b" } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="welcome" />
      <Stack.Screen name="compose" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit-profile" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit-post/[id]" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit-event/[id]" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit-session/[id]" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit-blog/[id]" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit-listing/[id]" options={{ presentation: "modal" }} />
      <Stack.Screen name="report" options={{ presentation: "modal" }} />
      <Stack.Screen name="reports" />
      <Stack.Screen name="organizers" />
      <Stack.Screen name="account" />
      <Stack.Screen name="rules" />
      <Stack.Screen name="privacy" />
      <Stack.Screen name="messages/index" />
      <Stack.Screen name="messages/[id]" />
      <Stack.Screen name="event/[id]" />
      <Stack.Screen name="session/[id]" />
      <Stack.Screen name="feedback/[id]" />
      <Stack.Screen name="listing/[id]" />
      <Stack.Screen name="blog/index" />
      <Stack.Screen name="blog/[id]" />
      <Stack.Screen name="drafts" />
      <Stack.Screen name="saved" />
      <Stack.Screen name="post/[id]" />
      <Stack.Screen name="photos/[postId]" />
      <Stack.Screen name="user/[id]" />
      <Stack.Screen name="follows/[id]" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <StatusBar style="light" />
        <RootNavigator />
      </AuthProvider>
    </QueryClientProvider>
  );
}

// Beklenmeyen bir hatada boş ekran yerine bu görünür. Web'de sayfayı baştan yüklüyor:
// yeni sürüm yayınlanınca açık kalmış eski sayfa dosyalarını bulamayıp buraya düşebilir.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View className="flex-1 items-center justify-center bg-zinc-950 px-8">
      <Text className="text-center text-base text-zinc-300">Bir şeyler ters gitti.</Text>
      <Pressable
        onPress={() => (Platform.OS === "web" ? window.location.reload() : retry())}
        className="mt-4 rounded-xl bg-blue-600 px-5 py-3 active:bg-blue-700"
        accessibilityRole="button"
      >
        <Text className="font-semibold text-white">Yeniden aç</Text>
      </Pressable>
      {__DEV__ ? (
        <Text className="mt-4 text-center text-xs text-zinc-500">{error.message}</Text>
      ) : null}
    </View>
  );
}
