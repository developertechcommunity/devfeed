import { useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";
import { Platform } from "react-native";

import { COMMUNITY_NAME } from "@/lib/community";

function setMeta(name: string, content: string | null) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (content === null) {
    tag?.remove();
    return;
  }
  if (!tag) {
    tag = document.createElement("meta");
    tag.name = name;
    document.head.append(tag);
  }
  tag.content = content;
}

// Tarayıcı sekmesindeki ad ve arama motorlarının gösterdiği açıklama. Telefonda iş yapmaz.
export function useWebPage(title?: string, description?: string) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web" || !title) return;
      const before = document.title;
      const beforeText = document.head.querySelector<HTMLMetaElement>(
        'meta[name="description"]'
      )?.content;

      const shown = `${title} · ${COMMUNITY_NAME}`;
      document.title = shown;
      if (description) setMeta("description", description);
      return () => {
        // Yeni açılan sayfa kendi adını çoktan yazmış olabilir
        if (document.title !== shown) return;
        document.title = before;
        setMeta("description", beforeText ?? null);
      };
    }, [title, description])
  );
}

// Blog dışındaki sayfalar üyelere açık, arama sonuçlarında çıkmasın
export function useSearchEngines(pathname: string) {
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const isBlog = pathname === "/blog" || pathname.startsWith("/blog/");
    setMeta("robots", isBlog ? null : "noindex");
  }, [pathname]);
}
