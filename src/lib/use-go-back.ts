import { useRouter, type Href } from "expo-router";

// Ekran doğrudan bir bağlantıyla açıldıysa ya da sayfa yenilendiyse dönülecek yer yok, fallback açılır
export function useGoBack(fallback: Href = "/") {
  const router = useRouter();

  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(fallback);
  };
}
