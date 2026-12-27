import type { User } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";

// Kayıt ekranı bu işareti koyuyor, karşılama bitince ya da geçilince kaldırılıyor
export const WELCOME_FLAG = { needs_welcome: true };

export function needsWelcome(user: User): boolean {
  return user.user_metadata.needs_welcome === true;
}

export async function finishWelcome() {
  const { error } = await supabase.auth.updateUser({ data: { needs_welcome: false } });
  if (error) throw new Error("Kaydedilemedi. Bağlantını kontrol edip tekrar dene.");
}

// Girişten ve karşılamadan sonra açılacak sayfa. Yönlendirmeyi kök düzen yapıyor.
let nextPath: string | null = null;

export const afterSignIn = {
  set: (path: string) => {
    nextPath = path;
  },
  peek: () => nextPath,
  clear: () => {
    nextPath = null;
  },
};
