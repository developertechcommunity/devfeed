import { Platform, Share } from "react-native";

// Uygulama bir web adresinden açıldıysa o sayfanın bağlantısı, yoksa null.
// Deneme sırasındaki yerel adresler başkasının işine yaramayacağı için verilmez.
export function webLink(path: string): string | null {
  if (Platform.OS !== "web" || window.location.protocol !== "https:") return null;
  return window.location.origin + path;
}

// Paylaşma penceresini açar. Tarayıcı bunu desteklemiyorsa (örneğin adres https değilse)
// metni panoya kopyalar ve "copied" döner.
export async function shareText(message: string): Promise<"shared" | "copied"> {
  if (Platform.OS !== "web") {
    await Share.share({ message });
    return "shared";
  }

  if ("share" in navigator) {
    try {
      await navigator.share({ text: message });
      return "shared";
    } catch (error) {
      // Pencereyi kapatmak hata değil
      if ((error as Error).name === "AbortError") return "shared";
    }
  }

  const area = document.createElement("textarea");
  area.value = message;
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (!copied) throw new Error("Kopyalanamadı");
  return "copied";
}
