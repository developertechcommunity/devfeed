// Telefonla çekilen fotoğrafın içinde çekildiği yer, saat ve cihaz bilgisi duruyor.
// Yüklemeden önce bunlar siliniyor. JPEG'de yalnızca fotoğrafın hangi yöne çevrileceği
// korunuyor, yoksa yan dönmüş görünürdü.

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export function removeMetadata(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return cleanJpeg(bytes);
  if (ascii(bytes, 1, 3) === "PNG") return cleanPng(bytes);
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return cleanWebp(bytes);
  throw new Error("Bu dosya türü desteklenmiyor. JPEG, PNG ya da WebP seç.");
}

// Exif bölümündeki yön değeri: 1 düz, 3 ters, 6 ve 8 yan
function readOrientation(segment: Uint8Array): number {
  const view = new DataView(segment.buffer, segment.byteOffset, segment.byteLength);
  const start = 10;
  if (ascii(segment, 4, 4) !== "Exif" || segment.length < start + 8) return 1;

  const little = view.getUint16(start) === 0x4949;
  const table = start + view.getUint32(start + 4, little);
  if (table + 2 > segment.length) return 1;

  const count = view.getUint16(table, little);
  for (let i = 0; i < count; i++) {
    const entry = table + 2 + i * 12;
    if (entry + 12 > segment.length) return 1;
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
  }
  return 1;
}

// Yalnızca yön bilgisini taşıyan en küçük Exif bölümü
function orientationSegment(orientation: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00,
    0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00,
    orientation, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
}

function cleanJpeg(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const kept: Uint8Array[] = [];
  let orientation = 1;
  let position = 2;

  while (position + 4 <= bytes.length && bytes[position] === 0xff) {
    const marker = bytes[position + 1];
    // Görüntünün kendisi başladı, kalanı olduğu gibi alınıyor
    if (marker === 0xda) break;

    const end = position + 2 + ((bytes[position + 2] << 8) | bytes[position + 3]);
    const segment = bytes.subarray(position, end);
    // E1: Exif ve XMP, ED: IPTC, FE: yorum
    if (marker === 0xe1) orientation = Math.max(orientation, readOrientation(segment));
    else if (marker !== 0xed && marker !== 0xfe) kept.push(segment);
    position = end;
  }

  // Görüntünün bittiği yerden sonrasına küçük resim ya da video eklenmiş olabiliyor
  let end = bytes.length;
  for (let i = position; i + 1 < bytes.length; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
      end = i + 2;
      break;
    }
  }

  const start = new Uint8Array([0xff, 0xd8]);
  const direction =
    orientation > 1 && orientation <= 8 ? [orientationSegment(orientation)] : [];
  return join([start, ...direction, ...kept, bytes.subarray(position, end)]);
}

const PNG_TEXT = ["eXIf", "tEXt", "zTXt", "iTXt", "tIME"];

function cleanPng(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept = [bytes.subarray(0, 8)];

  for (let position = 8; position + 12 <= bytes.length; ) {
    const end = position + 12 + view.getUint32(position);
    const type = ascii(bytes, position + 4, 4);
    if (!PNG_TEXT.includes(type)) kept.push(bytes.subarray(position, end));
    if (type === "IEND") break;
    position = end;
  }
  return join(kept);
}

function cleanWebp(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.slice(0, 12)];

  for (let position = 12; position + 8 <= bytes.length; ) {
    const size = view.getUint32(position + 4, true);
    const end = position + 8 + size + (size % 2);
    const type = ascii(bytes, position, 4);
    if (type === "VP8X") {
      // Başlıktaki "Exif ve XMP var" işaretleri de kalkıyor
      const header = bytes.slice(position, end);
      header[8] &= ~0b1100;
      kept.push(header);
    } else if (type !== "EXIF" && type !== "XMP ") {
      kept.push(bytes.subarray(position, end));
    }
    position = end;
  }

  const result = join(kept);
  new DataView(result.buffer).setUint32(4, result.length - 8, true);
  return result;
}
