import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useAuth } from "@/lib/auth";
import { photoUrl, POST_PHOTOS } from "@/lib/photos";
import { supabaseAnonKey } from "@/lib/supabase";
import type { PostPhoto } from "@/types/db";

// Kart içinde çok uzun ya da çok geniş fotoğraf ekranı kaplamasın; tamamı dokununca açılıyor
const TALLEST = 4 / 5;
const WIDEST = 2;

type Props = { postId: string; photos: PostPhoto[]; authorName: string };

export function PostPhotos({ postId, photos, authorName }: Props) {
  const router = useRouter();
  if (photos.length === 0) return null;

  const [first] = photos;
  const isSingle = photos.length === 1;
  const singleRatio = Math.min(WIDEST, Math.max(TALLEST, first.width / first.height));

  return (
    <View className="mt-3 flex-row flex-wrap justify-between gap-y-1.5 overflow-hidden rounded-xl">
      {photos.map((photo, index) => (
        <Pressable
          key={photo.path}
          onPress={() => router.push({ pathname: "/photos/[postId]", params: { postId } })}
          className="overflow-hidden bg-zinc-900"
          style={{ width: isSingle ? "100%" : "49%", aspectRatio: isSingle ? singleRatio : 1 }}
          accessibilityRole="button"
          accessibilityLabel={photoLabel(authorName, index, photos.length)}
        >
          <PrivatePhoto photo={photo} fit="cover" />
        </Pressable>
      ))}
    </View>
  );
}

export function photoLabel(authorName: string, index: number, count: number): string {
  const order = count > 1 ? ` ${index + 1}/${count}` : "";
  return `${authorName} tarafından paylaşılan fotoğraf${order}`;
}

// Fotoğraf herkese açık bir adreste durmuyor. Kişinin oturumuyla isteniyor, gönderiyi
// görüp göremeyeceğine de her istekte veritabanı karar veriyor. Blog kapaklarını oturumu
// olmayan da isteyebiliyor; ona yalnızca yayındaki yazıların kapağı açılıyor.
export function PrivatePhoto({
  photo,
  fit,
  bucket = POST_PHOTOS,
}: {
  photo: PostPhoto;
  fit: "cover" | "contain";
  bucket?: string;
}) {
  const { session } = useAuth();
  const token = session?.access_token ?? supabaseAnonKey;
  // Hangi oturum anahtarıyla yüklenemedi; anahtar yenilenince kendiliğinden yeniden denenir
  const [failedWith, setFailedWith] = useState<string | null>(null);

  const source = useMemo(
    () => ({
      uri: photoUrl(bucket, photo.path),
      headers: { Authorization: `Bearer ${token}`, apikey: supabaseAnonKey! },
      cacheKey: photo.path,
    }),
    [bucket, photo.path, token]
  );

  if (failedWith === token) {
    return (
      <View className="flex-1 items-center justify-center p-4">
        <Text
          onPress={() => setFailedWith(null)}
          accessibilityRole="button"
          className="text-center text-sm text-zinc-400"
        >
          Fotoğraf yüklenemedi. Tekrar dene
        </Text>
      </View>
    );
  }
  return (
    <Image
      source={source}
      style={{ width: "100%", height: "100%" }}
      contentFit={fit}
      transition={150}
      onError={() => setFailedWith(token ?? null)}
    />
  );
}
