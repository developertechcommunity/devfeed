import { removeAllAvatars } from "@/lib/avatars";
import { clearPhotoCache } from "@/lib/photo-cache";
import { removeAllPostPhotos } from "@/lib/photos";
import { createTemporaryClient, supabase } from "@/lib/supabase";

export const MIN_PASSWORD = 8;

const MESSAGES: Record<string, string> = {
  invalid_credentials: "E-posta ya da şifre hatalı.",
  email_not_confirmed: "E-posta adresini henüz onaylamadın.",
  otp_expired: "Kod yanlış ya da süresi dolmuş.",
  same_password: "Yeni şifren eskisinden farklı olmalı.",
  weak_password: "Bu şifre çok kolay tahmin edilir, daha uzun bir şifre dene.",
  user_already_exists: "Bu e-postayla bir hesap var. Giriş yapmayı dene.",
  email_exists: "Bu e-postayla bir hesap var. Giriş yapmayı dene.",
  email_address_invalid: "Bu e-posta adresi geçerli görünmüyor.",
  email_address_not_authorized:
    "Bu adrese e-posta gönderilemiyor. Uygulamanın e-posta ayarı henüz yapılmamış.",
  over_email_send_rate_limit: "Çok sık e-posta istendi. Biraz sonra tekrar dene.",
  over_request_rate_limit: "Çok sık denedin. Biraz sonra tekrar dene.",
};

// Supabase'in İngilizce hatalarının Türkçesi
export function authMessage(error: { code?: string }): string {
  return MESSAGES[error.code ?? ""] ?? "İşlem yapılamadı. Bağlantını kontrol edip tekrar dene.";
}

// Fotoğraflar önce siliniyor: depoda dosyası olan hesabı Supabase sildirmiyor
export async function deleteAccount(userId: string, email: string, password: string) {
  // Açık kalmış bir telefondan başkası silemesin diye şifre soruluyor
  const { error: passwordError } = await createTemporaryClient().auth.signInWithPassword({
    email,
    password,
  });
  if (passwordError) {
    throw new Error(
      passwordError.code === "invalid_credentials"
        ? "Şifre hatalı."
        : authMessage(passwordError)
    );
  }

  await removeAllAvatars(userId);
  await removeAllPostPhotos();

  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw new Error("Hesap silinemedi. Tekrar dene.");

  // Hesap artık yok, yalnızca bu cihazdaki oturumu kapatmak yeterli
  await supabase.auth.signOut({ scope: "local" });
  await clearPhotoCache();
}
