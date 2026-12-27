import { SafeAreaView } from "react-native-safe-area-context";

import { ProfileView } from "@/components/profile-view";
import { useAuth } from "@/lib/auth";

export default function ProfileScreen() {
  const { user } = useAuth();

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      {user ? <ProfileView userId={user.id} /> : null}
    </SafeAreaView>
  );
}
