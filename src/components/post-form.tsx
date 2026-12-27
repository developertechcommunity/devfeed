import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useState, type ReactElement } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MAX_POST_PHOTOS, pickPostPhotos, type PickedPhoto } from "@/lib/photos";
import { useGoBack } from "@/lib/use-go-back";
import { useUnsavedForm } from "@/lib/use-unsaved";
import type { Post } from "@/types/db";

// Sınırlar supabase/schema.sql içindeki kontrollerle aynı
const MAX_CONTENT = 2000;
const MAX_CODE = 10000;

export type PostValues = Pick<Post, "content" | "code_snippet" | "code_language">;

type Props = {
  initial?: PostValues;
  submitLabel: string;
  // Gönderiyi kimlerin göreceği gibi, formun üstünde duran kısa bilgi
  note?: string;
  // Metnin altına eklenen ek seçenek
  extra?: ReactElement;
  // Kaydeder; hata fırlatırsa form açık kalır ve mesajı gösterir
  onSubmit: (values: PostValues, photos: PickedPhoto[]) => Promise<void>;
  // Fotoğraf yalnızca yeni gönderiye eklenebiliyor
  allowPhotos?: boolean;
};

// Yeni gönderi ve düzenleme ekranlarının ortak formu
export function PostForm({
  initial,
  submitLabel,
  note,
  extra,
  onSubmit,
  allowPhotos = false,
}: Props) {
  const goBack = useGoBack();

  const [content, setContent] = useState(initial?.content ?? "");
  const [code, setCode] = useState(initial?.code_snippet ?? "");
  const [language, setLanguage] = useState(initial?.code_language ?? "");
  const [showCode, setShowCode] = useState(Boolean(initial?.code_snippet));

  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const addPhotos = useMutation({
    mutationFn: () => pickPostPhotos(MAX_POST_PHOTOS - photos.length),
    onSuccess: (added) => setPhotos((current) => [...current, ...added]),
  });

  const leaveFreely = useUnsavedForm(content, code, language, photos.map((photo) => photo.uri));

  const submit = useMutation({
    mutationFn: () =>
      onSubmit(
        {
          content: content.trim(),
          code_snippet: showCode && code.trim() ? code : null,
          code_language: showCode && language.trim() ? language.trim() : null,
        },
        photos
      ),
    onSuccess: () => {
      leaveFreely();
      goBack();
    },
  });

  const canPost =
    content.trim().length > 0 &&
    content.length <= MAX_CONTENT &&
    !addPhotos.isPending &&
    !submit.isPending;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <View className="flex-row items-center justify-between border-b border-zinc-900 px-4 py-3">
          <Pressable onPress={goBack} hitSlop={8} className="tap" accessibilityRole="button">
            <Text className="text-base text-zinc-400">Vazgeç</Text>
          </Pressable>

          <Pressable
            onPress={() => submit.mutate()}
            disabled={!canPost}
            className={`rounded-full px-5 py-2 ${
              canPost ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
            }`}
            accessibilityRole="button"
          >
            {submit.isPending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text className="font-semibold text-white">{submitLabel}</Text>
            )}
          </Pressable>
        </View>

        <ScrollView className="flex-1 px-4 pt-4" keyboardShouldPersistTaps="handled">
          {note ? <Text className="mb-3 text-sm text-blue-400">{note}</Text> : null}

          <TextInput
            className="min-h-[120px] text-[17px] leading-6 text-white"
            placeholder="Ne üzerinde çalışıyorsun?"
            placeholderTextColor="#878791"
            multiline
            autoFocus
            value={content}
            onChangeText={setContent}
            maxLength={MAX_CONTENT}
            accessibilityLabel="Ne üzerinde çalışıyorsun?"
          />

          {showCode ? (
            <View className="mt-4 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
              <TextInput
                className="border-b border-zinc-800 px-3 py-2 text-sm text-zinc-300"
                placeholder="Dil (örn. typescript)"
                placeholderTextColor="#878791"
                autoCapitalize="none"
                value={language}
                onChangeText={setLanguage}
                accessibilityLabel="Dil (örn. typescript)"
              />
              <TextInput
                className="min-h-[140px] p-3 font-mono text-[13px] leading-5 text-zinc-200"
                placeholder="Kodu buraya yapıştır"
                placeholderTextColor="#878791"
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                value={code}
                onChangeText={setCode}
                maxLength={MAX_CODE}
                accessibilityLabel="Kodu buraya yapıştır"
              />
            </View>
          ) : null}

          {photos.length ? (
            <View className="mt-4 flex-row flex-wrap gap-3">
              {photos.map((photo, index) => (
                <View key={photo.uri} className="h-24 w-24 overflow-hidden rounded-xl bg-zinc-900">
                  <Image
                    source={photo.uri}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                    accessibilityLabel={`Eklenen fotoğraf ${index + 1}`}
                  />
                  <Pressable
                    onPress={() => setPhotos((all) => all.filter((item) => item !== photo))}
                    className="absolute right-1 top-1 h-8 w-8 items-center justify-center rounded-full bg-black/70"
                    accessibilityRole="button"
                    accessibilityLabel={`${index + 1}. fotoğrafı çıkar`}
                  >
                    <Ionicons name="close" size={18} color="#fff" />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <View className="mt-4 flex-row flex-wrap gap-2">
            <AddButton
              title={showCode ? "Kodu kaldır" : "Kod ekle"}
              onPress={() => setShowCode((prev) => !prev)}
            />
            {allowPhotos && photos.length < MAX_POST_PHOTOS ? (
              <AddButton
                title={addPhotos.isPending ? "Hazırlanıyor" : "Fotoğraf ekle"}
                disabled={addPhotos.isPending}
                onPress={() => addPhotos.mutate()}
              />
            ) : null}
          </View>
          {addPhotos.error ? (
            <Text className="mt-2 text-sm text-red-400">{addPhotos.error.message}</Text>
          ) : null}
          {photos.length && !content.trim() ? (
            <Text className="mt-2 text-sm text-zinc-400">
              Paylaşmak için birkaç kelime de yaz.
            </Text>
          ) : null}

          {extra}

          {submit.error ? (
            <Text className="mt-4 text-sm text-red-400">
              {(submit.error as Error).message}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AddButton({
  title,
  onPress,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className="rounded-lg border border-zinc-800 px-3 py-2.5 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className="text-sm text-zinc-300">{title}</Text>
    </Pressable>
  );
}
