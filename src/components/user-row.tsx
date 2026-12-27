import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/avatar";
import type { UserSummary } from "@/types/db";

type Props = {
  user: UserSummary;
  // Adın yanındaki küçük yazı
  tag?: string;
  // Satırın sağındaki düğme. Satırın kendisi profili açtığı için onun dışında duruyor.
  action?: ReactNode;
};

export function UserRow({ user, tag, action }: Props) {
  const router = useRouter();
  const name = user.display_name ?? user.username;

  return (
    <View className="flex-row items-center border-b border-zinc-900">
      <Pressable
        onPress={() => router.push({ pathname: "/user/[id]", params: { id: user.id } })}
        className="flex-1 flex-row items-center gap-3 px-4 py-3 active:bg-zinc-900"
        accessibilityRole="button"
      >
        <Avatar name={name} url={user.avatar_url} />
        <View className="flex-1">
          <Text className="font-semibold text-white" numberOfLines={1}>
            {name}
          </Text>
          <Text className="text-sm text-zinc-500" numberOfLines={1}>
            @{user.username}
            {tag ? ` · ${tag}` : null}
          </Text>
          {user.headline ? (
            <Text className="mt-0.5 text-sm text-zinc-300" numberOfLines={1}>
              {user.headline}
            </Text>
          ) : null}
          {user.skills?.length ? (
            <Text className="mt-0.5 text-sm text-zinc-500" numberOfLines={1}>
              {user.skills.join(", ")}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {action ? <View className="pr-4">{action}</View> : null}
    </View>
  );
}

export function RowButton({
  title,
  label,
  danger = false,
  disabled = false,
  onPress,
}: {
  title: string;
  // Ekran okuyucu hangi kişinin düğmesi olduğunu da söylesin
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      className="tap rounded-xl border border-zinc-800 px-3 py-2 active:bg-zinc-900"
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text className={`text-sm font-medium ${danger ? "text-red-400" : "text-white"}`}>
        {title}
      </Text>
    </Pressable>
  );
}
