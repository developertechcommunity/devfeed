# DevFeed'i açma

Sırayla git. İlk bölüm tarayıcıda, ikincisi bilgisayarında, üçüncüsü telefonunda. Denemek için ilk dört bölüm yeter.

## 1. Supabase (bir kez, tarayıcıda)

1. supabase.com'da oturum aç ve **New project** ile boş bir proje oluştur.
2. Sol menüden **SQL Editor**'ü aç. Projedeki `supabase/kurulum.sql` dosyasının tamamını yapıştır, **Run**'a bas. Supabase tablo silen komutlar için uyarı gösterebilir. Boş projede silinecek bir şey yok, onaylayabilirsin.
3. **Authentication > Sign In / Providers > Email** bölümünde **Confirm email** ayarını kapat. Denerken e-posta onayı beklememiş olursun. 5. bölümde yeniden açacaksın.
4. Üstteki **Connect** düğmesine bas. **Project URL** ve **Publishable key** değerleri birazdan lazım olacak. **Secret key** değerini uygulamaya hiç yazma.

## 2. Bilgisayarında (bir kez)

1. Kodu indir (GitHub'da **Code > Download ZIP**), zip'i aç, çıkan klasörü `devfeed` adıyla Masaüstü'ne taşı.
2. **Terminal** uygulamasını aç, şunu yapıştırıp Enter'a bas:

```
cd ~/Desktop/devfeed && cp -n .env.example .env; open -e .env
```

3. Açılan dosyada iki satırın `=` işaretinden sonrasını Supabase'den aldığın adres ve anahtarla değiştir, kaydet ve kapat.
4. Terminale dön, şunu çalıştır ve bitmesini bekle:

```
npm install
```

## 3. Her açışında

```
cd ~/Desktop/devfeed && npx expo start --clear
```

Bu pencere açık kaldıkça uygulama çalışır. Kapatmak için Control ve C'ye birlikte bas.

**Bilgisayarda görmek için:** klavyede `w` tuşuna bas.

**Telefonda, tarayıcıyla (iPhone ve Android, en kolayı):**

1. Telefonla bilgisayar aynı Wi-Fi'da olsun.
2. Terminalde yeni bir pencere aç ve bilgisayarının adresini öğren:

```
ipconfig getifaddr en0
```

3. Telefonun tarayıcısına `http://` yaz, çıkan sayıyı ekle, sonuna `:8081` koy. Örneğin `http://192.168.1.25:8081`.

**Android'de uygulama olarak:** Play Store'dan **Expo Go**'yu kur, Terminal'deki karekodu onunla okut.

**iPhone'da uygulama olarak:** Expo Go'yu kurmak için artık ücretli Apple geliştirici üyeliği gerekiyor (Expo'nun kendi belgeleri, 26 Aralık 2026). Şimdilik tarayıcı yolu yeter.

## 4. Kendini organizatör yap (bir kez)

Uygulamada kayıt ol. Sonra Supabase'de SQL Editor'e şunu yapıştır, `KULLANICI_ADIN` yerine kendi kullanıcı adını yaz ve çalıştır:

```
insert into public.community_members (community_id, user_id, role)
select c.id, p.id, 'organizer'
from public.communities c, public.profiles p
where c.slug = 'dtc' and p.username = 'KULLANICI_ADIN'
on conflict (community_id, user_id) do update set role = 'organizer'
returning role;
```

Sonuçta `organizer` yazan bir satır görmelisin. Hiç satır çıkmazsa kullanıcı adı eşleşmemiştir. Uygulamayı yenileyince Etkinlikler sekmesinde "Etkinlik ekle" görünür.

İlk organizatör topluluk sorumlusu olur, o yüzden bunu ilk kendin için çalıştır. Diğer organizatörleri uygulamadan eklersin: Profil, sonra **Organizatörler**.

Buraya kadarı denemek için yeterli. Üyelere açmadan önce aşağıdaki üç bölümü de yap.

## 5. E-posta gönderme

Bu bölümü yapmadan "Şifremi unuttum" üyelerde çalışmaz: Supabase'in hazır e-posta hizmeti yalnızca projenin ekibindeki adreslere, saatte en fazla 2 e-posta gönderiyor (Supabase belgeleri, 26 Aralık 2026).

1. Resend ya da Brevo gibi bir e-posta gönderme hizmetinde hesap aç. Bu hizmetler genellikle kendi alan adını doğrulamanı ister.
2. Supabase'de **Authentication** altındaki SMTP ayarını aç, hizmetin verdiği bilgileri oraya yaz.
3. **Authentication > Email Templates** sayfasında **Confirm sign up** metnini şununla değiştir:

```
<h2>DevFeed'e hoş geldin</h2>
<p>Onay kodun: <strong>{{ .Token }}</strong></p>
```

4. Aynı sayfada **Reset password** metnini şununla değiştir:

```
<h2>DevFeed şifreni yenile</h2>
<p>Kodun: <strong>{{ .Token }}</strong></p>
<p>Bunu sen istemediysen bu e-postayı yok sayabilirsin.</p>
```

5. **Confirm email** ayarını yeniden aç. Aynı yerde en kısa şifre uzunluğunu 8 yap.
6. Yeni bir adresle kayıt olup kodu dene, sonra "Şifremi unuttum"u dene.

Ücretsiz planda e-posta metinleri ancak 2. adımdan sonra değiştirilebiliyor.

## 6. Kurallar ve gizlilik metni

İkisi de uygulamada hazır, ama taslak. Kayıt ekranından, Hesap ayarları'ndan ve giriş sayfasıyla Profil'in en altından açılıyor.

1. Uygulamada ikisini de oku. Metinler `src/lib/legal.ts` dosyasında, istediğin cümleyi değiştirebilirsin.
2. Aynı dosyanın başındaki üç boşluğu tırnakların içine doldur: iletişim adresi, e-posta hizmeti, yürürlük tarihi. Sunucu bölgesinde Frankfurt, barındırma hizmetinde Netlify yazıyor, başkasını kullanıyorsan onları da değiştir. Hepsi dolunca sayfadaki taslak uyarısı kalkar. İşleten olarak Developer Tech Community yazıyor, topluluk adını `src/lib/community.ts` dosyasından değiştirebilirsin.
3. Gizlilik metnini yayınlamadan önce kişisel veri konusunu bilen bir hukukçuya göster.

## 7. Web adresinde açma

Üyeler bağlantıya dokunup girer, isterse telefonunun ana ekranına ekler. Bilgisayarının açık kalması gerekmez.

Adımlar Netlify'a göre yazıldı, çünkü hazırlanan klasörü tarayıcıya sürüklemek yetiyor. Hesap açmadan önce ücretsiz planın sınırlarına bak. Ekran adları aşağıdakinden biraz farklı olabilir.

1. Terminalde şunu çalıştır. `devfeed` klasörünün içinde `dist` adında bir klasör hazırlar, hiçbir yere yüklemez:

```
cd ~/Desktop/devfeed && npm run web-yayin && open .
```

2. netlify.com'da hesap aç ve elle yükleme (**Deploy manually**) alanına `dist` klasörünü sürükle.
3. Verdiği `https://` adresini telefonunda aç, giriş yap ve bir etkinliğin bağlantısını kendine gönderip dene.
4. Supabase'de **Authentication > URL Configuration** sayfasında **Site URL** alanına bu adresi yaz.

**Ana ekrana ekleme:** iPhone'da Safari'de Paylaş düğmesi, sonra **Ana Ekrana Ekle**. Android'de Chrome menüsünden **Ana ekrana ekle**.

**Blog:** `https://` adresinin sonuna `/blog` eklenince hesabı olmayanlar da yazıları okur. Bir yazının bağlantısını mesajlaşma uygulamasında paylaşınca kutuda topluluğun adı görünür. Yazının başlığı, özeti ve kapağı görünsün istersen 1. adımdaki komutu sitenin adresiyle çalıştır, sonra `dist` klasörünü yeniden yükle:

```
cd ~/Desktop/devfeed && npm run web-yayin -- https://SITENIN-ADRESI && open .
```

Bu, o anda yayında olan yazılar için hazırlanır. Yeni yazı yayınladığında, başlığını değiştirdiğinde ya da **bir yazıyı yayından kaldırdığında** komutu yeniden çalıştırıp klasörü yükle: kaldırdığın yazının metni hemen kapanır, ama başlığı, özeti ve kapağı eski klasörde kalır.

**Güncelleme:** kodu değiştirdikten sonra 1. adımı yeniden çalıştır, yeni `dist` klasörünü Netlify'da aynı sitenin **Deploys** sayfasına sürükle.

## Takılırsan

- **Telefonda sayfa açılmıyor:** Mac gelen bağlantılara izin sorarsa izin ver. Kafe ve ofis ağları cihazların birbirini görmesini engelleyebilir, telefonunun paylaştığı internetle dene.
- **"Gönderiler yüklenemedi":** `.env` içindeki adres ve anahtarı kontrol et, sonra 3. bölümdeki komutu yeniden çalıştır.
- **"Tablolar zaten kurulu":** kurulum daha önce yapılmış. Eski bir sürümün kurulum dosyasını çalıştırdıysan `supabase` klasöründe, o sürümdekinden sonraki numaralı dosyaları sırayla çalıştır.
- **SQL Editor dosyayı çok uzun bulursa:** `kurulum.sql` yerine önce `schema.sql`, sonra `002`den `016`ya kadar numaralı dosyaları sırayla çalıştır. Sonuç aynı.
- **Depo doluyor mu:** gönderi fotoğrafları Supabase'in **Storage** bölümünde birikir. Kalan yerini orada ara sıra kontrol et.
