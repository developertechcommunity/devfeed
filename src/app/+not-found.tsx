import { Link } from "expo-router";
import { Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function NotFoundScreen() {
  return (
    <SafeAreaView className="flex-1 items-center justify-center bg-zinc-950 px-8">
      <Text className="text-center text-base text-zinc-400">Böyle bir sayfa yok.</Text>
      <Link href="/" replace className="mt-4 font-semibold text-blue-400">
        Akışa git
      </Link>
    </SafeAreaView>
  );
}
