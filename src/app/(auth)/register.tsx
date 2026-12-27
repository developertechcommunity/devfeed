import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation } from "@tanstack/react-query";
import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { AuthField, AuthForm } from "@/components/auth-form";
import { authMessage, MIN_PASSWORD } from "@/lib/account";
import { COMMUNITY_NAME } from "@/lib/community";
import { RULES_VERSION } from "@/lib/legal";
import { supabase } from "@/lib/supabase";
import { WELCOME_FLAG } from "@/lib/welcome";

// Aynı kural supabase/009_release_hardening.sql içinde de var
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/;

export default function RegisterScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);

  const register = useMutation({
    mutationFn: async () => {
      const address = email.trim();
      const name = username.trim();

      if (!USERNAME_PATTERN.test(name)) {
        throw new Error(
          "Kullanıcı adı 3-30 karakter olmalı; harf, rakam ve alt çizgi içerebilir. Türkçe harf olmaz."
        );
      }
      if (password.length < MIN_PASSWORD) {
        throw new Error(`Şifre en az ${MIN_PASSWORD} karakter olmalı.`);
      }

      // Ad alınmışsa kayıt veritabanında anlaşılmaz bir hatayla düşüyor, önceden bakıyoruz
      const { data: taken } = await supabase.rpc("username_taken", { p_username: name });
      if (taken) throw new Error("Bu kullanıcı adı alınmış, başka bir ad dene.");

      // username metadata'ya yazılıyor; veritabanındaki trigger profil satırını bundan oluşturuyor
      const { data, error } = await supabase.auth.signUp({
        email: address,
        password,
        options: { data: { username: name, rules_version: RULES_VERSION, ...WELCOME_FLAG } },
      });
      if (error) throw new Error(authMessage(error));

      // E-posta doğrulaması açıkken oturum hemen açılmıyor
      if (!data.session) {
        router.push({ pathname: "/confirm-email", params: { email: address } });
      }
    },
  });

  return (
    <AuthForm
      title="Hesap oluştur"
      hint={`Ne üzerinde çalıştığını ${COMMUNITY_NAME} üyeleriyle paylaş`}
      error={register.error?.message}
      submitLabel="Kayıt ol"
      canSubmit={
        email.trim().length > 0 && username.trim().length > 0 && password.length > 0 && accepted
      }
      isPending={register.isPending}
      onSubmit={() => register.mutate()}
      footer={
        <View className="flex-row gap-1">
          <Text className="text-zinc-500">Zaten hesabın var mı?</Text>
          <Link href="/login" className="font-semibold text-blue-400">
            Giriş yap
          </Link>
        </View>
      }
    >
      <AuthField
        placeholder="E-posta"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <AuthField
        placeholder="Kullanıcı adı"
        autoComplete="username"
        value={username}
        onChangeText={setUsername}
      />
      <AuthField
        placeholder={`Şifre (en az ${MIN_PASSWORD} karakter)`}
        autoComplete="new-password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <Pressable
        onPress={() => setAccepted((value) => !value)}
        className="mt-2 flex-row items-center gap-3"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepted }}
        accessibilityLabel="Kuralları kabul ediyorum"
      >
        <Ionicons
          name={accepted ? "checkbox" : "square-outline"}
          size={24}
          color={accepted ? "#60a5fa" : "#878791"}
        />
        <Text className="flex-1 text-sm leading-5 text-zinc-300">
          Topluluk kurallarını kabul ediyorum, Gizlilik metnini okudum.
        </Text>
      </Pressable>
      <View className="flex-row gap-5 pl-9">
        <Link href="/rules" className="text-sm font-semibold text-blue-400">
          Kuralları oku
        </Link>
        <Link href="/privacy" className="text-sm font-semibold text-blue-400">
          Gizlilik metnini oku
        </Link>
      </View>
    </AuthForm>
  );
}
