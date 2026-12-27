import { useMutation } from "@tanstack/react-query";
import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { AuthField, AuthForm } from "@/components/auth-form";
import { SiteFooter } from "@/components/site-footer";
import { authMessage } from "@/lib/account";
import { COMMUNITY_NAME } from "@/lib/community";
import { supabase } from "@/lib/supabase";

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const login = useMutation({
    mutationFn: async () => {
      const address = email.trim();
      const { error } = await supabase.auth.signInWithPassword({ email: address, password });

      if (error?.code === "email_not_confirmed") {
        router.push({ pathname: "/confirm-email", params: { email: address } });
      } else if (error) {
        throw new Error(authMessage(error));
      }
      // Başarılı girişte yönlendirmeyi kök layout yapıyor, burada bir şey yapmıyoruz
    },
  });

  return (
    <AuthForm
      title="devfeed"
      hint={`${COMMUNITY_NAME} yazılımcılarının akışı`}
      error={login.error?.message}
      submitLabel="Giriş yap"
      canSubmit={email.trim().length > 0 && password.length > 0}
      isPending={login.isPending}
      onSubmit={() => login.mutate()}
      pageFooter={<SiteFooter />}
      footer={
        <>
          <Link href="/forgot-password" className="font-semibold text-blue-400">
            Şifremi unuttum
          </Link>
          <View className="flex-row gap-1">
            <Text className="text-zinc-500">Hesabın yok mu?</Text>
            <Link href="/register" className="font-semibold text-blue-400">
              Kayıt ol
            </Link>
          </View>
        </>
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
        placeholder="Şifre"
        autoComplete="current-password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
    </AuthForm>
  );
}
