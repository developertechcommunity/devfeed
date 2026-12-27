// Uygulamanın web'de yayınlanacak halini "dist" klasörüne hazırlar.
// Hiçbir yere yüklemez; klasörü barındırma hizmetine sen taşırsın.
//
//   npm run web-yayin                              yalnızca uygulama
//   npm run web-yayin -- https://uygulama-adresin  blog yazılarının paylaşım kutusu da
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { addBlogPages } = require("./blog-paylasim");

const root = path.join(__dirname, "..");
const dist = path.join(root, "dist");

function stop(message) {
  console.error(`\nDurdu: ${message}`);
  process.exit(1);
}

// Sitenin adresi verildiyse; sonundaki eğik çizgi ve fazlası atılıyor
const typed = process.argv[2];
const site = typed && URL.canParse(typed) ? new URL(typed) : null;
if (typed && site?.protocol !== "https:") {
  stop("uygulamanın adresi https:// ile başlamalı. Örnek: npm run web-yayin -- https://ornek.com");
}

if (fs.existsSync(path.join(root, ".env"))) process.loadEnvFile(path.join(root, ".env"));
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

if (!url.startsWith("https://") || url.includes("xxxx") || !key || key.endsWith("...")) {
  stop(".env dosyasında Supabase adresi ve Publishable key yok. KURULUM.md 2. bölüme bak.");
}

// Bu değerler sayfanın koduna giriyor, gizli anahtar herkese açılmış olurdu
function isSecretKey(value) {
  if (value.startsWith("sb_secret_")) return true;
  try {
    return JSON.parse(Buffer.from(value.split(".")[1], "base64url")).role === "service_role";
  } catch {
    return false;
  }
}
if (isSecretKey(key)) {
  stop(".env dosyasındaki anahtar gizli olan. Yerine Publishable key yaz, gizli anahtarı Supabase'de yenile.");
}

const result = spawnSync("npx", ["expo", "export", "-p", "web", "--clear", "--output-dir", "dist"], {
  cwd: root,
  stdio: "inherit",
});
if (result.status !== 0) stop("web sürümü hazırlanamadı, üstteki hataya bak.");

// Bazı hizmetler "node_modules" adlı klasörleri yüklemiyor; simge yazı tipi orada kalırsa
// düğmelerin simgeleri görünmez. Klasörün adı ve ona giden adresler değiştiriliyor.
const from = path.join(dist, "assets", "node_modules");
if (fs.existsSync(from)) {
  fs.renameSync(from, path.join(dist, "assets", "paketler"));

  for (const name of fs.readdirSync(dist, { recursive: true })) {
    if (!/\.(js|css|html)$/.test(name)) continue;
    const file = path.join(dist, name);
    const text = fs.readFileSync(file, "utf8");
    const changed = text.replaceAll("/assets/node_modules/", "/assets/paketler/");
    if (changed !== text) fs.writeFileSync(file, changed);
  }
}

async function finish() {
  if (site) {
    try {
      const { posts, missingCovers } = await addBlogPages({
        dist,
        site: site.origin,
        supabaseUrl: url.replace(/\/+$/, ""),
        key,
      });
      console.log(`\n${posts} blog yazısının paylaşım kutusu hazırlandı.`);
      if (missingCovers) console.log(`${missingCovers} yazının kapağı okunamadı, kutusu kapaksız.`);
    } catch (error) {
      // Uygulama bunsuz da çalışır, kutularda topluluğun adı görünür
      console.log(`\nBlog yazılarının paylaşım kutuları hazırlanamadı: ${error.message}`);
    }
  }

  console.log('\n"dist" klasörü hazır. Sonraki adım KURULUM.md 7. bölümde.');

  const legal = fs.readFileSync(path.join(root, "src", "lib", "legal.ts"), "utf8");
  if (/^ {2}\w+: "",$/m.test(legal)) {
    console.log(
      "Dikkat: kurallar ve gizlilik metni hâlâ taslak görünüyor. Üyelere açmadan önce src/lib/legal.ts dosyasını doldur (KURULUM.md 6. bölüm)."
    );
  }
}

finish();
