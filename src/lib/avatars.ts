import * as ImagePicker from "expo-image-picker";

import { prepare, uploadPhoto, type PickedPhoto } from "@/lib/photos";
import { supabase, supabaseUrl } from "@/lib/supabase";

// Kova ve izinler supabase/004_avatars.sql içinde
const BUCKET = "avatars";
const AVATAR_SIDE = 640;

// Galeriyi açar. Vazgeçilirse null döner, uygun olmayan fotoğrafta hata fırlatır.
export async function pickAvatar(): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  return result.canceled ? null : prepare(result.assets[0], AVATAR_SIDE);
}

// Her yüklemede yeni ad veriliyor: aynı adres kullanılırsa eski fotoğraf önbellekten
// gelmeye devam ederdi
export async function uploadAvatar(userId: string, photo: PickedPhoto): Promise<string> {
  const path = await uploadPhoto(BUCKET, userId, photo);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// Artık kullanılmayan fotoğrafı depodan siler. GitHub adresleri depoda olmadığı için atlanır.
// Silinemezse kullanıcıyı ilgilendiren bir şey bozulmuyor, bu yüzden hata göstermiyoruz.
export async function removeUploadedAvatar(url: string | null) {
  const path = url?.split(`/storage/v1/object/public/${BUCKET}/`)[1];
  if (path) await supabase.storage.from(BUCKET).remove([decodeURIComponent(path)]);
}

// Hesap silinirken kullanıcının klasöründeki her şeyi siler
export async function removeAllAvatars(userId: string) {
  const bucket = supabase.storage.from(BUCKET);

  const { data: files, error } = await bucket.list(userId, { limit: 1000 });
  if (error) throw new Error("Fotoğrafların silinemedi. Tekrar dene.");
  if (files.length === 0) return;

  const { error: removeError } = await bucket.remove(
    files.map((file) => `${userId}/${file.name}`)
  );
  if (removeError) throw new Error("Fotoğrafların silinemedi. Tekrar dene.");
}

// Veritabanına uygulama dışından başka bir adres yazılabilir. Yalnızca bildiğimiz yerler
// yükleniyor; yoksa profiline bakanların IP adresi o adrese giderdi.
const PHOTO_SOURCES = [
  `${supabaseUrl}/storage/v1/object/public/${BUCKET}/`,
  "https://github.com/",
  // Cihazdan yeni seçilmiş, daha yüklenmemiş fotoğraf
  "file:",
  "blob:",
  "data:image/",
];

export function isKnownPhoto(url: string): boolean {
  return PHOTO_SOURCES.some((source) => url.startsWith(source));
}

export function githubAvatarUrl(githubName: string): string {
  return `https://github.com/${githubName}.png?size=200`;
}
