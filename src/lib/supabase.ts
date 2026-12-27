import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";

import type { Database } from "@/types/db";

export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
export const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  // .env dosyası yoksa hata mesajı anlaşılır olsun diye burada patlıyoruz
  throw new Error(
    "EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_ANON_KEY tanımlı değil. .env.example dosyasını .env olarak kopyalayıp doldurun."
  );
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Mobilde URL üzerinden oturum yakalama yok, bu yüzden kapalı
    detectSessionInUrl: false,
  },
});

// Oturumu diske yazmayan ayrı istemci. Şifre sıfırlarken ve şifre doğrularken
// uygulamanın kendi oturumu değişmesin diye kullanılıyor.
export function createTemporaryClient() {
  return createClient<Database>(supabaseUrl!, supabaseAnonKey!, {
    auth: {
      // Diske yazılmıyor; ad yalnızca istemciler birbirine karışmasın diye farklı
      storageKey: `devfeed-gecici-${Date.now()}`,
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

// Uygulama ön plandayken token yenileme çalışsın, arka plana düşünce dursun
AppState.addEventListener("change", (state) => {
  if (state === "active") {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});
