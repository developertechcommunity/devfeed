import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { ScreenHeader } from "@/components/screen-header";
import { deleteAccount } from "@/lib/account";
import { useAuth } from "@/lib/auth";
import { COMMUNITY_NAME } from "@/lib/community";
import { confirmDelete } from "@/lib/confirm";
import { fetchMessagesOpen, messageKeys, setMessagesOpen } from "@/lib/messages";
import { fetchBlockedUsers, refreshEverything, safetyKeys, unblockUser } from "@/lib/safety";
import type { UserSummary } from "@/types/db";

export default function AccountScreen() {
  const { user } = useAuth();

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title="Hesap ayarları" />
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-4 py-6"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-sm text-zinc-400">E-posta</Text>
          <Text className="mt-1 text-base text-white">{user?.email}</Text>

          <View className="mt-8 gap-4">
            <Link href="/rules" className="text-base text-blue-400">
              Topluluk kuralları
            </Link>
            <Link href="/privacy" className="text-base text-blue-400">
              Gizlilik metni
            </Link>
          </View>

          <MessageSetting />
          <BlockedUsers />
          <DeleteAccount />

          <Text className="mt-10 text-center text-sm text-zinc-500">
            DevFeed, {COMMUNITY_NAME} topluluğunun uygulaması.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MessageSetting() {
  const queryClient = useQueryClient();
  const isOpen = useQuery({ queryKey: messageKeys.open, queryFn: fetchMessagesOpen });

  const change = useMutation({
    mutationFn: setMessagesOpen,
    // Düğme hemen dönsün; kaydedilemezse eski haline gelir
    onMutate: (next) => queryClient.setQueryData(messageKeys.open, next),
    onError: (_error, next) => queryClient.setQueryData(messageKeys.open, !next),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: messageKeys.all }),
  });

  return (
    <View className="mt-8">
      <View className="flex-row items-center justify-between gap-4">
        <Text className="flex-1 text-lg font-bold text-white">Özel mesajlar</Text>
        <Switch
          value={isOpen.data ?? true}
          onValueChange={(next) => change.mutate(next)}
          disabled={isOpen.data === undefined || change.isPending}
          trackColor={{ false: "#3f3f46", true: "#2563eb" }}
          thumbColor="#ffffff"
          accessibilityLabel="Özel mesajlar açık"
        />
      </View>
      <Text className="mt-1 text-sm leading-5 text-zinc-400">
        Aynı etkinliğe katıldığın ya da karşılıklı takipleştiğin üyeler sana yazabilir. Açık bir
        ilanın varsa bütün üyeler yazabilir. Kapatırsan kimse yazamaz, sen de yazamazsın. Eski
        mesajların durur.
      </Text>
      {isOpen.error || change.error ? (
        <Text
          onPress={() => isOpen.refetch()}
          className="mt-2 text-sm text-red-400"
          accessibilityRole="button"
        >
          {change.error ? "Kaydedilemedi. Tekrar dene." : "Ayar yüklenemedi. Tekrar dene"}
        </Text>
      ) : null}
    </View>
  );
}

function BlockedUsers() {
  const blocked = useQuery({ queryKey: safetyKeys.blocked, queryFn: fetchBlockedUsers });

  return (
    <View className="mt-8">
      <Text className="text-lg font-bold text-white">Engellediklerin</Text>
      {blocked.isLoading ? (
        <ActivityIndicator className="mt-4" color="#60a5fa" />
      ) : blocked.error ? (
        <Text
          onPress={() => blocked.refetch()}
          className="mt-2 text-sm text-blue-400"
          accessibilityRole="button"
        >
          Liste yüklenemedi. Tekrar dene
        </Text>
      ) : blocked.data?.length ? (
        blocked.data.map((item) => <BlockedUser key={item.id} blocked={item} />)
      ) : (
        <Text className="mt-2 text-sm text-zinc-400">Kimseyi engellemedin.</Text>
      )}
    </View>
  );
}

function BlockedUser({ blocked }: { blocked: UserSummary }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const name = blocked.display_name ?? blocked.username;

  const unblock = useMutation({
    mutationFn: () => unblockUser(user!.id, blocked.id),
    onSuccess: () => refreshEverything(queryClient),
  });

  return (
    <View className="mt-3 flex-row items-center gap-3">
      <Avatar name={name} url={blocked.avatar_url} />
      <View className="flex-1">
        <Text className="font-semibold text-white" numberOfLines={1}>
          {name}
        </Text>
        <Text className="text-sm text-zinc-500" numberOfLines={1}>
          {unblock.error ? "Kaldırılamadı. Tekrar dene." : `@${blocked.username}`}
        </Text>
      </View>
      <Pressable
        onPress={() => unblock.mutate()}
        disabled={unblock.isPending}
        className="rounded-xl border border-zinc-800 px-4 py-2.5 active:bg-zinc-900"
        accessibilityRole="button"
      >
        <Text className="font-medium text-white">Engeli kaldır</Text>
      </Pressable>
    </View>
  );
}

function DeleteAccount() {
  const { user } = useAuth();
  const [password, setPassword] = useState("");

  // Oturum kapandığı için giriş ekranına kök düzen götürüyor
  const remove = useMutation({
    mutationFn: () => deleteAccount(user!.id, user!.email!, password),
  });
  const canDelete = password.length > 0 && !remove.isPending;

  return (
    <View className="mt-10 border-t border-zinc-900 pt-6">
      <Text className="text-lg font-bold text-white">Hesabı sil</Text>
      <Text className="mt-1 text-sm leading-5 text-zinc-400">
        Profilin, gönderilerin, fotoğrafların, yorumların, soruların, ilanların ve beğenilerin kalıcı olarak
        silinir. Mesajlaşmaların karşındaki kişilerden de silinir. Topluluk adına yazdığın blog
        yazıları adın olmadan kalır. Bu geri alınamaz.
      </Text>
      <TextInput
        className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
        placeholder="Onaylamak için şifren"
        placeholderTextColor="#878791"
        autoCapitalize="none"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        accessibilityLabel="Onaylamak için şifren"
      />
      <Pressable
        onPress={() =>
          confirmDelete("Hesabın ve bütün paylaşımların kalıcı olarak silinsin mi?", () =>
            remove.mutate()
          )
        }
        disabled={!canDelete}
        className="mt-3 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
        accessibilityRole="button"
      >
        {remove.isPending ? (
          <ActivityIndicator size="small" color="#f87171" />
        ) : (
          <Text className={`font-medium ${canDelete ? "text-red-400" : "text-zinc-600"}`}>
            Hesabımı sil
          </Text>
        )}
      </Pressable>
      {remove.error ? (
        <Text className="mt-2 text-sm text-red-400">{remove.error.message}</Text>
      ) : null}
    </View>
  );
}
