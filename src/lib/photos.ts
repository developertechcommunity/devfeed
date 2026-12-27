import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

import { removeMetadata } from "@/lib/image-metadata";
import { writeErrorMessage } from "@/lib/safety";
import { supabase, supabaseUrl } from "@/lib/supabase";
import type { PostPhoto } from "@/types/db";

// Kovalar ve izinler supabase/004 ve 010 içinde; sınırlar oradakiyle aynı
export const POST_PHOTOS = "post-photos";
export const MAX_POST_PHOTOS = 4;
const MAX_BYTES = 5 * 1024 * 1024;
const POST_SIDE = 1920;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Seçilmiş ve yüklenmeye hazır fotoğraf; tarayıcıda küçültülmüş hali. uri yalnızca ekranda göstermek için.
export type PickedPhoto = {
  uri: string;
  data: ArrayBuffer;
  mimeType: string;
  width: number;
  height: number;
};

// Galeriyi açar. Vazgeçilirse boş liste döner, uygun olmayan fotoğrafta hata fırlatır.
export async function pickPostPhotos(limit: number): Promise<PickedPhoto[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 0.6,
    // iPhone'un HEIC fotoğrafları JPEG olarak gelsin
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return [];
  // Tarayıcı seçim sayısını sınırlamıyor
  return Promise.all(result.assets.slice(0, limit).map((asset) => prepare(asset, POST_SIDE)));
}

export async function prepare(
  asset: ImagePicker.ImagePickerAsset,
  maxSide: number
): Promise<PickedPhoto> {
  const photo =
    Platform.OS === "web" ? await redraw(asset.uri, maxSide) : await readFromPhone(asset);
  if (photo.data.byteLength > MAX_BYTES) throw new Error("Fotoğraf 5 MB'tan küçük olmalı.");
  return photo;
}

async function readFromPhone(asset: ImagePicker.ImagePickerAsset): Promise<PickedPhoto> {
  const mimeType = asset.mimeType ?? "image/jpeg";
  if (!EXTENSIONS[mimeType]) {
    throw new Error("Bu dosya türü desteklenmiyor. JPEG, PNG ya da WebP seç.");
  }
  // React Native'de Blob yükleme güvenilir değil, Supabase ArrayBuffer öneriyor
  const file = await fetch(asset.uri).then((response) => response.arrayBuffer());
  const { width, height, uri } = asset;
  return { uri, data: removeMetadata(new Uint8Array(file)).buffer, mimeType, width, height };
}

// Tarayıcıda fotoğraf küçültülüp yeniden çiziliyor. Böylece hem hızlı yükleniyor hem de
// içindeki konum bilgisi kalmıyor.
async function redraw(uri: string, maxSide: number): Promise<PickedPhoto> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new window.Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("Bu fotoğraf açılamadı. JPEG ya da PNG seç."));
    element.src = uri;
  });

  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

  const context = canvas.getContext("2d")!;
  // JPEG'de saydamlık yok, saydam yerler siyah çıkmasın
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85)
  );
  if (!blob) throw new Error("Bu fotoğraf açılamadı. JPEG ya da PNG seç.");

  return {
    uri: URL.createObjectURL(blob),
    data: await blob.arrayBuffer(),
    mimeType: "image/jpeg",
    width: canvas.width,
    height: canvas.height,
  };
}

// Klasör kişinin, blog kapağında topluluğun kimliği. Dosyanın yolunu döner.
export async function uploadPhoto(
  bucket: string,
  folder: string,
  photo: PickedPhoto
): Promise<string> {
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  const path = `${folder}/${name}.${EXTENSIONS[photo.mimeType]}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, photo.data, { contentType: photo.mimeType });
  if (error) throw error;
  return path;
}

// Biri yüklenemezse yüklenenleri de siler; gönderi ya bütün fotoğraflarıyla gider ya hiç
export async function uploadPostPhotos(
  userId: string,
  photos: PickedPhoto[]
): Promise<PostPhoto[]> {
  const results = await Promise.allSettled(
    photos.map(async (photo) => ({
      path: await uploadPhoto(POST_PHOTOS, userId, photo),
      width: photo.width,
      height: photo.height,
    }))
  );
  const uploaded = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : []
  );
  if (uploaded.length < photos.length) {
    await removePostPhotos(uploaded);
    // 403: depo izin vermedi, yazması durdurulmuş olabilir
    const denied = results.some(
      (result) => result.status === "rejected" && result.reason?.statusCode === "403"
    );
    throw new Error(
      writeErrorMessage(
        { code: denied ? "42501" : undefined },
        "Fotoğraflar yüklenemedi. Tekrar dene."
      )
    );
  }
  return uploaded;
}

export async function removePostPhotos(photos: PostPhoto[]) {
  if (photos.length === 0) return;
  await supabase.storage.from(POST_PHOTOS).remove(photos.map((photo) => photo.path));
}

export const photoUrl = (bucket: string, path: string) =>
  `${supabaseUrl}/storage/v1/object/${bucket}/${path}`;

// Silinen gönderilerden kalan dosyaları depodan kaldırır. Fotoğraf gönderi silindiği anda
// kimseye açılmaz oluyor; burada yalnızca yer açılıyor, o yüzden hata göstermiyoruz.
export async function emptyPhotoTrash() {
  const { data: paths } = await supabase.rpc("get_photo_trash");
  if (!paths?.length) return;

  const { error } = await supabase.storage.from(POST_PHOTOS).remove(paths);
  if (!error) await supabase.rpc("empty_photo_trash", { p_paths: paths });
}

// Hesap silinirken kullanıcının bütün gönderi fotoğraflarını siler
export async function removeAllPostPhotos() {
  const { data: paths, error } = await supabase.rpc("get_my_photo_paths");
  if (error) throw new Error("Fotoğrafların silinemedi. Tekrar dene.");

  for (let i = 0; i < paths.length; i += 100) {
    const { error: removeError } = await supabase.storage
      .from(POST_PHOTOS)
      .remove(paths.slice(i, i + 100));
    if (removeError) throw new Error("Fotoğrafların silinemedi. Tekrar dene.");
  }
}
