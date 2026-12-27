import { Image } from "expo-image";
import { Platform } from "react-native";

// Telefonda görülen fotoğrafların kopyası diskte duruyor; hesap kapanınca kalmasın
export async function clearPhotoCache() {
  if (Platform.OS === "web") return;
  await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => {});
}
