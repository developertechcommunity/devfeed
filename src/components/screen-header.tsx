import Ionicons from "@expo/vector-icons/Ionicons";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { useGoBack } from "@/lib/use-go-back";

type Props = {
  title: string;
  // Başlığa dokununca; titleLabel ekran okuyucuya ne olacağını söyler
  onPressTitle?: () => void;
  titleLabel?: string;
  // Dönülecek sayfa yoksa açılacak olan; verilmezse akış
  backTo?: Href;
  // Sağdaki düğmeler
  children?: ReactNode;
};

// Sekmelerin dışındaki ekranlar için geri düğmeli başlık
export function ScreenHeader({ title, onPressTitle, titleLabel, backTo, children }: Props) {
  const goBack = useGoBack(backTo);

  return (
    <View className="flex-row items-center gap-3 border-b border-zinc-900 px-4 py-3">
      <Pressable
        onPress={goBack}
        hitSlop={8}
        className="tap"
        accessibilityRole="button"
        accessibilityLabel="Geri"
      >
        <Ionicons name="arrow-back" size={24} color="#a1a1aa" />
      </Pressable>
      <Text
        className="flex-1 text-lg font-bold text-white"
        numberOfLines={1}
        onPress={onPressTitle}
        accessibilityRole={onPressTitle ? "button" : "header"}
        accessibilityLabel={titleLabel}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
