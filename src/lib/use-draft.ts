import { useState } from "react";

// Yarım kalan yorum, mesaj ve sorular: ekrandan çıkıp dönünce yerinde dursun.
// Yalnızca bellekte; uygulama kapanınca ya da hesap değişince silinir.
const drafts = new Map<string, string>();

export function clearDrafts() {
  drafts.clear();
}

export function useDraft(key: string, initial = "") {
  const [text, setText] = useState(() => drafts.get(key) || initial);

  function change(next: string) {
    if (next) drafts.set(key, next);
    else drafts.delete(key);
    setText(next);
  }

  // Gönderilirken yazılmaya başlanan sıradaki metin silinmesin
  function clearSent(sent: string) {
    if (drafts.get(key) === sent) drafts.delete(key);
    setText((now) => (now === sent ? "" : now));
  }

  return [text, change, clearSent] as const;
}
