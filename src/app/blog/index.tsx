import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BlogHome } from "@/components/blog-home";
import { SignInLink } from "@/components/join-invite";
import { ScreenHeader } from "@/components/screen-header";
import { useAuth } from "@/lib/auth";
import { COMMUNITY_NAME } from "@/lib/community";
import { useWebPage } from "@/lib/web-page";

// Hesabı olmayanlara da açık
export default function BlogScreen() {
  const { user, loading } = useAuth();
  useWebPage("Blog", `${COMMUNITY_NAME} yazıları`);

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      {user ? (
        <ScreenHeader title="Blog" />
      ) : (
        <View className="flex-row items-center gap-4 border-b border-zinc-900 px-4 py-3">
          <View className="flex-1">
            <Text className="text-xl font-bold text-white" accessibilityRole="header">
              Blog
            </Text>
            <Text className="text-sm text-zinc-500">{COMMUNITY_NAME}</Text>
          </View>
          {loading ? null : (
            <SignInLink href="/login" title="Giriş yap" className="font-semibold text-blue-400" />
          )}
        </View>
      )}
      <BlogHome />
    </SafeAreaView>
  );
}
