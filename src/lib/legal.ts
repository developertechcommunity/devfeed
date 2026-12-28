import { COMMUNITY_NAME } from "@/lib/community";

// Yayınlamadan önce doldurulacak bilgiler. Boş kalanlar uygulamada "[doldurulacak: ...]"
// diye görünür ve sayfanın üstünde metnin taslak olduğu yazar.
export const LEGAL = {
  // Uygulamayı işleten. Hukukçu bir kişi ya da kuruluş adı isterse buraya onu yaz.
  operator: COMMUNITY_NAME,
  // Üyelerin yazabileceği e-posta adresi
  contact: "",
  // Supabase projesini açarken seçilen sunucu bölgesi (Project Settings > General)
  serverRegion: "Frankfurt, Almanya",
  // Onay ve şifre kodlarını gönderen e-posta hizmetinin adı
  emailService: "",
  // Uygulamanın web sitesini barındıran hizmetin adı
  webHost: "Netlify",
  // Metinlerin yürürlük tarihi, örneğin "15 Ocak 2027"
  effectiveDate: "",
};

const LABELS: Record<keyof typeof LEGAL, string> = {
  operator: "uygulamayı işleten",
  contact: "iletişim adresi",
  serverRegion: "sunucu bölgesi",
  emailService: "e-posta hizmeti",
  webHost: "barındırma hizmeti",
  effectiveDate: "yürürlük tarihi",
};

export const isLegalDraft = Object.values(LEGAL).some((value) => !value);

// Kayıtta kabul edilen kuralların hangi sürüm olduğu üyenin hesabına yazılıyor
export const RULES_VERSION = LEGAL.effectiveDate || "taslak";

const info = (key: keyof typeof LEGAL) => LEGAL[key] || `[doldurulacak: ${LABELS[key]}]`;

export type LegalSection = { title: string; text?: string; items?: string[] };

export const RULES: LegalSection[] = [
  {
    title: "Burası ne için",
    text: `DevFeed, ${COMMUNITY_NAME} topluluğunun uygulaması. Yazılımcılar burada ne üzerinde çalıştığını paylaşıyor, etkinliklerde tanışanlar haberleşmeye devam ediyor. Kurallar herkes rahatça yazabilsin diye var.`,
  },
  {
    title: "Birbirimize nasıl davranıyoruz",
    items: [
      "Fikri eleştir, kişiyi değil. Hakaret, taciz, tehdit ve ayrımcılık yok.",
      "Herkes bir zamanlar yeni başladı. Soru soranı küçümseme.",
      "Başkasının yerine geçme, kendini olmadığın biri gibi tanıtma.",
      "Birinin telefonunu, adresini, özel mesajını ya da fotoğrafını izni olmadan paylaşma.",
      "Etkinlikte çektiğin fotoğrafta başkaları da varsa önce onlara sor.",
    ],
  },
  {
    title: "Ne paylaşıyoruz",
    items: [
      "Aynı ilanı tekrar tekrar atma, izinsiz reklam yapma.",
      "Paylaşmaya hakkın olmayan kodu ya da iş yerinin gizli bilgisini yazma.",
      "Kod parçalarında şifre ve API anahtarı bırakma.",
      "Başkasının bilgisayarına ya da hesabına zarar verecek kod ve bağlantı paylaşma.",
      "Yasalara aykırı içerik paylaşma.",
    ],
  },
  {
    title: "Etkinlik sohbetleri",
    items: [
      "Sohbeti ve katılımcı listesini yalnızca katılanlar ve organizatörler görür. Orada yazılanı izinsiz dışarı taşıma.",
      "Katılım kodunu etkinliğe gelmeyenlerle paylaşma.",
      "Konuşmacıya kısa ve saygılı sor. Organizatörler konuyla ilgisi olmayan soruyu silebilir.",
    ],
  },
  {
    title: "Blog",
    items: [
      "Yazıları organizatörler topluluk adına yayınlar, hesabı olmayanlar da okuyabilir.",
      "Yazıların altındaki yorumları yalnızca üyeler görür. Organizatörler konuyla ilgisi olmayan yorumu silebilir.",
    ],
  },
  {
    title: "İlanlar",
    items: [
      "İş, staj ya da proje arkadaşı aradığını kimin için aradığınla birlikte açıkça yaz. Ücret ve koşulları gizleme.",
      "Başvurandan para isteme, ilgisiz ürün ve hizmet reklamı yapma.",
      "İlanları üyeler verir, organizatörler önceden incelemez. Kurala uymayanı şikâyet et.",
    ],
  },
  {
    title: "Özel mesajlar",
    items: [
      "Aynı etkinliğe katılanlar ve birbirini takip edenler yazışabilir. Açık ilanı olana bütün üyeler yazabilir. İstemiyorsan Hesap ayarları'ndan mesajları kapat.",
      "Yanıt vermeyene ısrarla yazma. Mesajla toplu ilan ya da reklam gönderme.",
      "Rahatsız eden mesajı yanındaki üç noktadan şikâyet et.",
    ],
  },
  {
    title: "Kurala uyulmazsa",
    text: "Gönderi, yorum, soru, ilan, mesaj ve kişileri üç nokta düğmesinden şikâyet edebilir ya da engelleyebilirsin. Şikâyetlere organizatörler bakar, kimin şikâyet ettiğini uygulamada görmezler. Kurala uymayan içeriği kaldırabilir, kişiyi etkinlikten çıkarabilir ya da yazmasını durdurabilirler. Yazması durdurulan kişi okumaya devam eder.",
  },
  {
    title: "Karara katılmıyorsan",
    text: `${info("contact")} adresine yaz.`,
  },
];

export const PRIVACY: LegalSection[] = [
  {
    title: "Verilerinden kim sorumlu",
    text: `DevFeed'i ${info("operator")} işletiyor. Verilerinle ilgili her konuda ${info("contact")} adresine yazabilirsin.`,
  },
  {
    title: "Hangi bilgileri saklıyoruz",
    items: [
      "Hesap: e-posta adresin, kullanıcı adın, kayıt tarihin ve kabul ettiğin kuralların sürümü. Şifrenin kendisi saklanmaz, geri çevrilemeyen bir karşılığı saklanır.",
      "Profil: yazdıysan görünen adın, ne yaptığın, hakkında yazın, teknolojilerin, GitHub ve LinkedIn adların, fotoğrafın.",
      "Paylaşımlar: gönderilerin, fotoğrafların, kod parçaların, yorumların, beğenilerin ve takip ettiklerin.",
      "Fotoğraflar: yüklediğin fotoğrafın içindeki konum, saat ve cihaz bilgisi yüklenmeden önce silinir.",
      "Özel mesajlar: yazdıkların, sana yazılanlar, zamanları, konuşmayı en son ne zaman okuduğun ve mesajları kapattıysan bu ayar.",
      "Etkinlikler: katıldığın etkinlikler, sohbette yazdıkların, sorduğun sorular, verdiğin oylar ve yanlış kod denemelerinin zamanı. Bir etkinlikten çıkarıldıysan bunun kaydı.",
      "Etkinlik değerlendirmelerin: verdiğin puan ve yazdıysan yorumun.",
      "İlanların: türü, metni, yeri, teknolojileri, eklediğin bağlantı ve ne zaman kapanacağı. İlan üzerinden kiminle yazıştığının kaydı.",
      "Kaydettiğin gönderiler ve blog yazıları, ne zaman kaydettiğin.",
      "Güvenlik: engellediğin kişiler, yaptığın ve hakkında yapılan şikâyetler, yazman durdurulduysa bunun kaydı. Çok hızlı yazmayı önlemek için son yazdıklarının zamanı.",
      "Bildirimlerin ve okunup okunmadıkları.",
      "Oturum: giriş zamanın, bağlandığın IP adresi ve tarayıcının ya da cihazının türü. Bunları giriş hizmetimiz Supabase tutar.",
      "Blogu hesabın olmadan okursan adını ya da e-postanı istemeyiz. IP adresin, aşağıdaki hizmetlerin kayıtlarında kalabilir.",
    ],
  },
  {
    title: "Ne için kullanıyoruz",
    text: "Hesabını açmak, paylaşımlarını göstermek, etkinlikte tanıştıklarınla haberleşmeni sağlamak, bildirim göstermek ve şikâyetleri incelemek için. Uygulamada reklam ve ziyaretçi izleme aracı yok.",
  },
  {
    title: "Kim neyi görür",
    items: [
      "Herkes, hesabı olmasa da: blogda yayınlanan yazılar ve kapak fotoğrafları. Altındaki yorumları ve beğenileri yalnızca üyeler görür.",
      "Üyeler: profilin, genel akıştaki gönderilerin ve fotoğrafların, yorumların, beğenilerin, takipçilerin ve takip ettiklerin. Bir etkinlikte konuşmacıysan programda adın.",
      "Bir etkinliğe katılanlar ve organizatörleri: o etkinliğe katıldığın, sohbette yazdıkların, paylaştığın fotoğraflar ve sorduğun sorular. Bir soruya oy verdiğini göstermiyoruz, yalnızca oy sayısı görünür.",
      "Üyeler: açık ilanların. Kapanan ilanını yalnızca sen görürsün.",
      "Yazıştığın kişi: ona yazdığın mesajlar. Mesajların okunup okunmadığı iki tarafa da gösterilmez.",
      "Organizatörler: etkinliklerine verilen puanlar ve yorumlar, kimin yazdığı olmadan. Sonuçlar en az üç değerlendirme gelince açılır. Yorumunda yazdıklarından kim olduğun anlaşılabilir.",
      "Organizatörler: etkinlikten çıkarılanlar, yazması durdurulanlar, blog taslakları ve bir yazıyı hangi organizatörün yazdığı.",
      "Organizatörler: şikâyet edilen içerik, varsa fotoğrafları ve şikâyete eklenen not. Özel mesajlarda yalnızca şikâyet edilen mesajı görürler, konuşmanın geri kalanını göremezler. Şikâyet edenin adını uygulamada görmezler, ama mesajın içeriğinden anlaşılabilir.",
      "Yalnızca sen: e-posta adresin, bildirimlerin, kaydettiğin gönderiler ve yazılar, engellediğin kişiler.",
      "Uygulamayı işleten ekip: hizmeti yürütmek için veritabanına erişebilir. Özel mesajlar, etkinlik sohbetleri, oylar, değerlendirmeleri kimin yazdığı, kaydedilen gönderiler, engeller ve şikâyet edenler de buna dahil. Özel mesajlar uçtan uca şifreli değil, bu yüzden şifre gibi gizli bilgileri mesajla gönderme.",
      "Üye olmayanlar blogdan başka içeriği göremez. Yalnızca profil fotoğrafının tam adresini bilen biri fotoğrafı açabilir, kayıt ekranında da bir kullanıcı adının alınıp alınmadığı görülebilir.",
    ],
  },
  {
    title: "Hangi hizmetlerden geçiyor",
    items: [
      `Supabase: veritabanı, giriş ve fotoğraflar. Sunucuların yeri: ${info("serverRegion")}.`,
      `${info("emailService")}: onay ve şifre kodlarını e-postana gönderir.`,
      `${info("webHost")}: uygulamanın web sitesini barındırır.`,
      "GitHub: fotoğrafını GitHub'dan alan üyelerin fotoğrafı oradan yüklenir. Bu sırada GitHub, bakan kişinin IP adresini görebilir.",
      "Google Takvim: Android'de ya da telefon uygulamasında Takvime ekle'ye dokunursan Google'ın sayfası açılır, etkinliğin adı, tarihi, yeri ve açıklaması oraya geçer. Bilgisayarda ve iPhone tarayıcısında yalnızca bir takvim dosyası iner.",
    ],
  },
  {
    title: "Ne kadar saklıyoruz",
    items: [
      "Paylaşımların sen silene ya da hesabını kapatana kadar kalır.",
      "Gönderini sildiğinde fotoğrafları hemen kimseye açılmaz olur, dosyaları da depodan silinir.",
      "Bir etkinlikten ayrılırsan ya da çıkarılırsan sohbette yazdıkların kalır. Hepsini etkinliğin sayfasından silebilirsin.",
      "İlanın 30 gün sonra kendiliğinden kapanır, sen silene kadar yalnızca sende kalır.",
      "Özel mesajını sildiğinde iki taraftan da silinir. Konuşmayı sildiğinde yalnızca sende görünmez olur, karşındaki de silince veritabanından kalkar.",
      "Birini engellediğinde konuşmanız ikinizden de gizlenir ama silinmez. Engeli kaldırırsan geri gelir.",
      "Hesap ayarlarından hesabını sildiğinde profilin, fotoğrafların, paylaşımların, soruların, ilanların, değerlendirmelerin, etkinlik kayıtların, bildirimlerin ve engellerin silinir. Özel mesajlaşmaların karşındaki kişilerden de silinir.",
      "Blog yazıları topluluğa ait. Yazan organizatör hesabını silerse yazı kalır, yazanın adı silinir.",
      "Yaptığın şikâyetler adın silinerek kalır. Şikâyet kapanınca içeriğin kopyası ve yazılan not silinir.",
      "Hizmet sağlayıcıların güvenlik kayıtlarında ve yedeklerinde bir süre daha iz kalabilir.",
      "Cihazında oturumunun açık kalması için gereken bilgi durur, çıkış yapınca silinir. Baktığın fotoğrafların geçici kopyaları tarayıcında bir süre daha kalabilir.",
    ],
  },
  {
    title: "Hakların",
    text: `Hangi verilerini tuttuğumuzu sorabilir, düzeltilmesini ya da silinmesini isteyebilir, 6698 sayılı Kişisel Verilerin Korunması Kanunu'nun 11. maddesindeki diğer haklarını kullanabilirsin. Bunun için ${info("contact")} adresine yaz.`,
  },
];
