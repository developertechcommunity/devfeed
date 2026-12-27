import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { ProfileView } from "@/components/profile-view";
import { ScreenHeader } from "@/components/screen-header";

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title="Profil" />
      <ProfileView userId={id} />
    </SafeAreaView>
  );
}
