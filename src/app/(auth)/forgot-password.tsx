import { useMutation } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { AuthField, AuthForm } from "@/components/auth-form";
import { authMessage, MIN_PASSWORD } from "@/lib/account";
import { createTemporaryClient, supabase } from "@/lib/supabase";

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: async (address: string) => {
      const { error } = await supabase.auth.resetPasswordForEmail(address);
      if (error) throw new Error(authMessage(error));
    },
    onSuccess: (_data, address) => setSentTo(address),
  });

  if (sentTo) {
    return (
      <NewPassword
        email={sentTo}
        resend={() => send.mutate(sentTo)}
        resendError={send.error?.message}
      />
    );
  }

  return (
    <AuthForm
      title="Şifremi unuttum"
      hint="Hesabının e-posta adresini yaz, sana bir kod gönderelim."
      error={send.error?.message}
      submitLabel="Kod gönder"
      canSubmit={email.trim().length > 0}
      isPending={send.isPending}
      onSubmit={() => send.mutate(email.trim())}
      footer={
        <Link href="/login" className="font-semibold text-blue-400">
          Girişe dön
        </Link>
      }
    >
      <AuthField
        placeholder="E-posta"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
    </AuthForm>
  );
}

function NewPassword({
  email,
  resend,
  resendError,
}: {
  email: string;
  resend: () => void;
  resendError?: string;
}) {
  // Kod doğrulanınca oturum açılıyor. Asıl istemcide açılsaydı şifre daha
  // değişmeden akışa yönlendirilirdi, o yüzden ayrı istemcide yapılıyor.
  const [client] = useState(createTemporaryClient);
  const [verified, setVerified] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");

  const change = useMutation({
    mutationFn: async () => {
      if (!verified) {
        const { error } = await client.auth.verifyOtp({
          email,
          token: code.trim(),
          type: "recovery",
        });
        if (error) throw new Error(authMessage(error));
        // Kod tek kullanımlık; şifre beğenilmezse ikinci denemede tekrar sorulmamalı
        setVerified(true);
      }

      const { error } = await client.auth.updateUser({ password });
      if (error) throw new Error(authMessage(error));

      // Hesaba başkası girmiş olabilir, bütün cihazlardaki oturumlar kapansın
      await client.auth.signOut({ scope: "global" });

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw new Error("Şifren değişti. Giriş ekranından girebilirsin.");
    },
  });

  return (
    <AuthForm
      title="Yeni şifre"
      hint={`${email} adresiyle bir hesap varsa e-postayla bir kod gönderdik. Birkaç dakika sürebilir, istenmeyenlere de bak.`}
      error={change.error?.message ?? resendError}
      submitLabel="Şifreyi değiştir"
      canSubmit={(verified || code.trim().length >= 6) && password.length >= MIN_PASSWORD}
      isPending={change.isPending}
      onSubmit={() => change.mutate()}
      footer={
        <>
          {verified ? null : (
            <Text
              onPress={resend}
              className="font-semibold text-blue-400"
              accessibilityRole="button"
            >
              Kodu yeniden gönder
            </Text>
          )}
          <Link href="/login" className="text-zinc-400">
            Girişe dön
          </Link>
        </>
      }
    >
      {verified ? null : (
        <AuthField
          placeholder="E-postadaki kod"
          autoComplete="one-time-code"
          keyboardType="number-pad"
          maxLength={10}
          value={code}
          onChangeText={setCode}
        />
      )}
      <AuthField
        placeholder={`Yeni şifre (en az ${MIN_PASSWORD} karakter)`}
        autoComplete="new-password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
    </AuthForm>
  );
}
