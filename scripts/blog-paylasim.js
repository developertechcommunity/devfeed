// Blog yazısının bağlantısı bir mesajlaşma uygulamasında paylaşılınca kutuda topluluğun adı
// yerine yazının başlığı, özeti ve kapağı görünsün diye her yayınlanmış yazıya kendi HTML
// dosyasını yazar. Sayfanın kendisi aynı uygulama; yalnızca üstündeki etiketler farklı.
//
// Yalnızca hesabı olmayanların da okuyabildiği bilgiyi, herkese açık anahtarla okur.
const fs = require("node:fs");
const path = require("node:path");

const PAGE = 50;

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const tag = (attribute, name, content) =>
  `<meta ${attribute}="${name}" content="${escapeHtml(content)}" />`;

// Uygulamanın boş sayfasındaki genel başlık ve etiketlerin yerine yazınınkileri koyar.
// Barındırma hizmeti sunucuda sayfa hazırlayabiliyorsa bu fonksiyon orada da kullanılabilir.
function blogPageHtml(html, { title, summary, community, url, image }) {
  const name = `${title} · ${community}`;
  const tags = [
    tag("property", "og:type", "article"),
    tag("property", "og:site_name", community),
    tag("property", "og:title", title),
    ...(summary
      ? [tag("name", "description", summary), tag("property", "og:description", summary)]
      : []),
    tag("property", "og:url", url),
    ...(image
      ? [
          tag("property", "og:image", image.url),
          tag("property", "og:image:width", String(image.width)),
          tag("property", "og:image:height", String(image.height)),
          tag("name", "twitter:card", "summary_large_image"),
        ]
      : []),
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
  ].join("\n    ");

  // Değişimler fonksiyonla: başlıkta "$&" gibi işaretler olursa bozulmasın
  return html
    .replace(/\s*<meta (?:property="og:[^"]*"|name="description")[^>]*>/g, "")
    .replace(/<title>[^]*?<\/title>/, () => `<title>${escapeHtml(name)}</title>\n    ${tags}`);
}

async function fetchPosts(supabaseUrl, headers) {
  const posts = [];
  for (let before = null; ; before = posts.at(-1).published_at) {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_blog_posts`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ p_list: "published", p_limit: PAGE, p_before: before }),
    });
    if (!response.ok) throw new Error(`yazılar okunamadı (${response.status})`);
    const page = await response.json();
    posts.push(...page);
    if (page.length < PAGE) return posts;
  }
}

// dist: hazırlanmış web klasörü, site: uygulamanın https adresi
async function addBlogPages({ dist, site, supabaseUrl, key }) {
  const headers = { apikey: key, authorization: `Bearer ${key}` };
  const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  const posts = await fetchPosts(supabaseUrl, headers);
  const folder = path.join(dist, "blog");
  fs.mkdirSync(path.join(folder, "kapak"), { recursive: true });

  let missingCovers = 0;
  for (const post of posts) {
    // Kimlik dosya adı oluyor; beklenen biçimde değilse atla
    if (!/^[0-9a-f-]{36}$/i.test(post.id)) continue;

    let image;
    if (post.cover) {
      // Kapak deposu kapalı, paylaşım kutusunu hazırlayan hizmet oradan okuyamaz
      const response = await fetch(
        `${supabaseUrl}/storage/v1/object/blog-covers/${post.cover.path}`,
        { headers }
      ).catch(() => null);
      if (response?.ok) {
        const extension = path.extname(post.cover.path).toLowerCase();
        const file = `${post.id}${/^\.(jpg|png|webp)$/.test(extension) ? extension : ".jpg"}`;
        fs.writeFileSync(
          path.join(folder, "kapak", file),
          Buffer.from(await response.arrayBuffer())
        );
        image = {
          url: `${site}/blog/kapak/${file}`,
          width: post.cover.width,
          height: post.cover.height,
        };
      } else {
        missingCovers += 1;
      }
    }

    fs.writeFileSync(
      path.join(folder, `${post.id}.html`),
      blogPageHtml(html, {
        title: post.title,
        summary: post.summary ?? "",
        community: post.community_name,
        url: `${site}/blog/${post.id}`,
        image,
      })
    );
  }
  return { posts: posts.length, missingCovers };
}

module.exports = { addBlogPages, blogPageHtml };
