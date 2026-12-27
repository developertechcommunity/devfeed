# DevFeed

Developer Tech Community'nin uygulaması. Yazılımcılar ne üzerinde çalıştığını paylaşır, etkinlikte tanışanlar haberleşmeye devam eder. Telefonda, tablette ve tarayıcıda çalışır.

## Neler var

- **Akış:** gönderi, kod parçası, fotoğraf, yorum, beğeni, kaydetme ve takip.
- **Etkinlikler:** kodla katılma, sohbet, duyurular, program, konuşmacıya soru, katılımcı listesi, takvime ekleme ve değerlendirme.
- **İlanlar:** iş, staj ve proje arkadaşı.
- **Mesajlar:** iki kişi arasında özel yazışma.
- **Blog:** organizatörler yazar, hesabı olmayanlar da okur.
- **Güvenlik:** şikâyet, engelleme, yazmayı durdurma ve hesap silme.

## Kurulum

Adım adım anlatım `KURULUM.md` dosyasında. Kısası:

1. Boş bir Supabase projesinde SQL Editor'e `supabase/kurulum.sql` dosyasını yapıştırıp çalıştır.
2. `.env.example` dosyasını `.env` adıyla kopyala, projenin adresini ve **Publishable key** değerini yaz. **Secret key** bu projede hiçbir yerde kullanılmaz.
3. Paketleri kurup uygulamayı başlat:

```bash
npm install
npx expo start
```

Bilgisayarda görmek için `w` tuşuna bas.

## Komutlar

| Komut | Ne yapar |
| --- | --- |
| `npx expo start` | Geliştirme sunucusunu açar |
| `npx tsc --noEmit` | Tipleri denetler |
| `npm run kurulum-sql` | Numaralı SQL dosyalarından `kurulum.sql` dosyasını yeniden üretir |
| `npm run web-yayin` | Web sürümünü `dist` klasörüne hazırlar, hiçbir yere yüklemez |
| `npm run web-yayin -- https://adresin` | Yukarıdaki ve blog yazılarının paylaşım kutusu |

## Klasörler

| Yer | İçinde ne var |
| --- | --- |
| `src/app` | Ekranlar. Her dosya bir adres (Expo Router) |
| `src/components` | Ekranların ortak parçaları |
| `src/lib` | Supabase istekleri ve yardımcılar |
| `src/types/db.ts` | Veritabanının tipleri |
| `supabase` | Tablolar, izinler ve fonksiyonlar |
| `public` | Web sürümünün sayfa iskeleti ve simgeleri |

Expo SDK 58, React Native, TypeScript, NativeWind, TanStack Query ve Supabase kullanılıyor.

## Veritabanını değiştirirken

- Kimin neyi görüp yazabileceğine uygulama değil veritabanı karar verir. Yeni tabloya izin kuralı yazmadan ekran ekleme.
- Yayındaki bir projede eski SQL dosyalarını değiştirme. Sıradaki numarayla yeni dosya ekle, `npm run kurulum-sql` çalıştır.
- `kurulum.sql` elle düzenlenmez ve yalnızca boş projede çalışır.

## Yayınlamadan önce

`src/lib/legal.ts` dosyasının başındaki beş boşluk (iletişim adresi, sunucu bölgesi, e-posta hizmeti, barındırma hizmeti, yürürlük tarihi) dolana kadar kurallar ve gizlilik metni taslak olarak görünür.
