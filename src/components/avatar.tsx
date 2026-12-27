import { Image } from "expo-image";
import { useState } from "react";
import { Text, View } from "react-native";

import { isKnownPhoto } from "@/lib/avatars";

type Props = {
  name: string;
  url?: string | null;
  size?: "sm" | "md" | "lg";
};

const BOX = { sm: "h-8 w-8", md: "h-10 w-10", lg: "h-20 w-20" };
const LETTER = { sm: "text-sm", md: "text-base", lg: "text-3xl" };

// Fotoğraf yoksa ya da yüklenemezse baş harf görünür
export function Avatar({ name, url, size = "md" }: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  return (
    <View
      className={`items-center justify-center overflow-hidden rounded-full bg-zinc-800 ${BOX[size]}`}
    >
      {url && url !== failedUrl && isKnownPhoto(url) ? (
        <Image
          source={url}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <Text className={`font-semibold text-zinc-300 ${LETTER[size]}`}>
          {name.charAt(0).toUpperCase()}
        </Text>
      )}
    </View>
  );
}
