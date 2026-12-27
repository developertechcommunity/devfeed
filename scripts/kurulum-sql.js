// supabase/ altındaki SQL dosyalarını sırayla birleştirip supabase/kurulum.sql üretir.
const fs = require("node:fs");
const path = require("node:path");

const folder = path.join(__dirname, "..", "supabase");

const HEADER = `-- =====================================================================
-- devfeed - tek seferde kurulum
-- Yeni ve bos bir Supabase projesinde SQL Editor'e yapistirip bir kez calistirin.
--
-- Bu dosyayi elle degistirmeyin. schema.sql ile numarali dosyalarin birlesimidir;
-- degisikligi onlarda yapip "npm run kurulum-sql" ile yeniden uretin.
-- =====================================================================
do $$
begin
  if to_regclass('public.profiles') is not null then
    raise exception 'Tablolar zaten kurulu. Bu dosya yalnizca bos bir projede calisir.';
  end if;
end;
$$;
`;

const numbered = fs
  .readdirSync(folder)
  .filter((name) => /^\d{3}_.*\.sql$/.test(name))
  .sort();

// Açıklamalar numaralı dosyalarda duruyor; tek dosya yapıştırılacağı için kısa kalsın
const parts = ["schema.sql", ...numbered].map((name) => {
  const lines = fs.readFileSync(path.join(folder, name), "utf8").split("\n");
  const code = lines.filter((line) => !line.trimStart().startsWith("--"));
  return `-- ${name}\n${code.join("\n").replace(/\n{3,}/g, "\n\n").trim()}`;
});

fs.writeFileSync(
  path.join(folder, "kurulum.sql"),
  [HEADER.trim(), ...parts].join("\n\n") + "\n"
);
console.log(`supabase/kurulum.sql hazır (${parts.length} dosya)`);
