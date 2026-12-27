import { usePreventRemove } from "expo-router";
import { useState } from "react";

import { confirmAction } from "@/lib/confirm";

const QUESTION = "Kaydetmediğin değişiklikler silinsin mi?";

// Yazılanlar kaydedilmeden ekrandan çıkılırsa sorar: Vazgeç, telefonun geri düğmesi, kaydırarak
// kapatma ve tarayıcının geri düğmesi. Sekme kapatılırken tarayıcı kendi uyarısını gösterir.
// Dönen fonksiyon, kaydettikten sonra sormadan çıkabilmek için.
export function useUnsavedWarning(isDirty: boolean): () => void {
  return usePreventRemove(isDirty, ({ repeat }) => confirmAction(QUESTION, "Sil", repeat));
}

// Formun alanlarını ilk halleriyle karşılaştırır
export function useUnsavedForm(...values: unknown[]): () => void {
  const now = JSON.stringify(values);
  const [first] = useState(now);
  return useUnsavedWarning(now !== first);
}
