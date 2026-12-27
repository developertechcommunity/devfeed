import { useMutation } from "@tanstack/react-query";
import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { AuthField, AuthForm } from "@/components/auth-form";
import { authMessage } from "@/lib/account";
import { supabase } from "@/lib/supabase";

// Kayıttan sonra, projede e-posta onayı açıksa
export default function ConfirmEmailScreen() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const [code, setCode] = useState("");

  const confirm = useMutation({
    mutationFn: async (address: string) => {
      // Oturum da açılıyor, akışa kök düzen götürüyor
      const { error } = await supabase.auth.verifyOtp({
        email: address,
        token: code.trim(),
        type: "email",
      });
      if (error) throw new Error(authMessage(error));
    },
  });

  const resend = useMutation({
    mutationFn: async (address: string) => {
      const { error } = await supabase.auth.resend({ type: "signup", email: address });
      if (error) throw new Error(authMessage(error));
    },
  });

  // Adres elle açıldıysa hangi e-postanın onaylanacağı belli değil
  if (!email) return <Redirect href="/login" />;

  return (
    <AuthForm
      title="E-postanı onayla"
      hint={`${email} adresine gelen kodu yaz. Kod yerine bağlantı geldiyse ona dokun, sonra giriş yap.`}
      error={confirm.error?.message ?? resend.error?.message}
      info={resend.isSuccess ? "Yeni kod gönderildi." : undefined}
      submitLabel="Onayla"
      canSubmit={code.trim().length >= 6}
      isPending={confirm.isPending}
      onSubmit={() => confirm.mutate(email)}
      footer={
        <>
          <Text
            onPress={() => resend.mutate(email)}
            className="font-semibold text-blue-400"
            accessibilityRole="button"
          >
            Kodu yeniden gönder
          </Text>
          <Link href="/login" className="text-zinc-400">
            Girişe dön
          </Link>
        </>
      }
    >
      <AuthField
        placeholder="E-postadaki kod"
        autoComplete="one-time-code"
        keyboardType="number-pad"
        maxLength={10}
        value={code}
        onChangeText={setCode}
      />
    </AuthForm>
  );
}
