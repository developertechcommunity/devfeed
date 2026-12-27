import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable } from "react-native";

import type { ReportKind } from "@/types/db";

type Props = {
  kind: ReportKind;
  targetId: string;
  userId: string;
  name: string;
};

export function ReportButton({ kind, targetId, userId, name }: Props) {
  const router = useRouter();

  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: "/report", params: { kind, targetId, userId, name } })
      }
      className="tap ml-auto"
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Şikâyet et ya da engelle"
    >
      <Ionicons name="ellipsis-horizontal" size={17} color="#878791" />
    </Pressable>
  );
}
