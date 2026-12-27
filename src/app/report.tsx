import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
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

import { ScreenHeader } from "@/components/screen-header";
import { useAuth } from "@/lib/auth";
import {
  blockUser,
  MAX_REPORT_NOTE,
  REASONS,
  refreshEverything,
  reportContent,
} from "@/lib/safety";
import { useGoBack } from "@/lib/use-go-back";
import { useUnsavedWarning } from "@/lib/use-unsaved";
import type { ReportKind, ReportReason } from "@/types/db";

const TITLES: Record<ReportKind, string> = {
  post: "Bu gönderiyi şikâyet et",
  comment: "Bu yorumu şikâyet et",
  message: "Bu mesajı şikâyet et",
  question: "Bu soruyu şikâyet et",
  listing: "Bu ilanı şikâyet et",
  user: "Bu kişiyi şikâyet et",
};

export default function ReportScreen() {
  const { kind, targetId, userId, name } = useLocalSearchParams<{
    kind: ReportKind;
    targetId: string;
    userId: string;
    name: string;
  }>();
  const { user } = useAuth();
  const goBack = useGoBack();
  const queryClient = useQueryClient();

  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");

  const report = useMutation({
    mutationFn: () => reportContent(kind, targetId, reason!, note),
  });

  // Yazılmış not varsa sorar; nedeni seçmek tek dokunuş
  const leaveFreely = useUnsavedWarning(note.trim() !== "" && !report.isSuccess);

  const block = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Oturum bulunamadı.");
      await blockUser(user.id, userId);
    },
    onSuccess: () => {
      leaveFreely();
      goBack();
      refreshEverything(queryClient);
    },
  });

  const canReport = reason !== null && !report.isPending;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title="Şikâyet et ya da engelle" />
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-4 py-6"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-lg font-bold text-white">{TITLES[kind]}</Text>
          {report.isSuccess ? (
            <Text className="mt-2 text-[15px] leading-6 text-emerald-400">
              Teşekkürler, şikâyetin organizatörlere iletildi.
            </Text>
          ) : (
            <>
              <Text className="mt-1 text-sm leading-5 text-zinc-400">
                {kind === "message"
                  ? "Organizatörler yalnızca bu mesajı, kimin yazdığını ve eklediğin notu görür. Konuşmanın geri kalanını göremezler. Adın gösterilmez ama mesajın içeriğinden anlaşılabilir."
                  : "Organizatörler inceler. Kimin şikâyet ettiğini görmezler."}
              </Text>

              <View className="mt-4 overflow-hidden rounded-xl border border-zinc-800">
                {REASONS.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => setReason(item.id)}
                    className="flex-row items-center gap-3 px-4 py-3.5 active:bg-zinc-900"
                    accessibilityRole="radio"
                    accessibilityState={{ checked: reason === item.id }}
                  >
                    <Ionicons
                      name={reason === item.id ? "radio-button-on" : "radio-button-off"}
                      size={20}
                      color={reason === item.id ? "#60a5fa" : "#878791"}
                    />
                    <Text className="flex-1 text-base text-white">{item.title}</Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                className="mt-3 min-h-[80px] rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-base text-white"
                placeholder="Eklemek istediğin bir şey (isteğe bağlı)"
                placeholderTextColor="#878791"
                multiline
                textAlignVertical="top"
                value={note}
                onChangeText={setNote}
                maxLength={MAX_REPORT_NOTE}
                accessibilityLabel="Eklemek istediğin bir şey (isteğe bağlı)"
              />

              <Pressable
                onPress={() => report.mutate()}
                disabled={!canReport}
                className={`mt-3 items-center rounded-xl py-3.5 ${
                  canReport ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
                }`}
                accessibilityRole="button"
              >
                {report.isPending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text className="font-semibold text-white">Şikâyet et</Text>
                )}
              </Pressable>
              {report.error ? (
                <Text className="mt-2 text-sm text-red-400">
                  Şikâyet gönderilemedi. Tekrar dene.
                </Text>
              ) : null}
            </>
          )}

          <View className="mt-8 border-t border-zinc-900 pt-6">
            <Text className="text-lg font-bold text-white">{name} kişisini engelle</Text>
            <Text className="mt-1 text-sm leading-5 text-zinc-400">
              Birbirinizin profilini, gönderilerini, yorumlarını ve ilanlarını göremezsiniz, ortak
              etkinliklerde de. Yazışamazsınız, eski mesajlarınız da ikinizde görünmez. Ona
              haber verilmez. Engeli Hesap ayarları&apos;ndan kaldırabilirsin.
            </Text>
            <Pressable
              onPress={() => block.mutate()}
              disabled={block.isPending}
              className="mt-4 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
              accessibilityRole="button"
            >
              <Text className="font-medium text-red-400">Engelle</Text>
            </Pressable>
            {block.error ? (
              <Text className="mt-2 text-sm text-red-400">Engellenemedi. Tekrar dene.</Text>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
