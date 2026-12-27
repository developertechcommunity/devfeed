// Blog yazılarının işaretleri: # başlık, - liste, 1. liste, > alıntı, ``` kod, **kalın**,
// `kod` ve [metin](https://adres). Tam bir Markdown değil. Sonuç HTML'e çevrilmiyor, her
// parça uygulamanın kendi yazı bileşenleriyle çiziliyor; yazıya eklenen HTML yazı olarak görünür.

export type Span = { text: string; bold?: boolean; code?: boolean; href?: string };

export type Block =
  | { kind: "heading"; level: number; spans: Span[] }
  | { kind: "paragraph"; spans: Span[] }
  | { kind: "quote"; spans: Span[] }
  | { kind: "list"; start: number | null; items: Span[][] }
  | { kind: "code"; code: string; language: string | null };

const FENCE = /^\s*```\s*([\w+#.-]*)\s*$/;
const HEADING = /^\s*(#{1,3})\s+(.+)$/;
const BULLET = /^\s*[-*]\s+(.+)$/;
const NUMBER = /^\s*(\d{1,4})\.\s+(.+)$/;
const QUOTE = /^\s*>\s?(.*)$/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  function endParagraph() {
    if (paragraph.length) {
      blocks.push({ kind: "paragraph", spans: parseInline(paragraph.join("\n")) });
    }
    paragraph = [];
  }

  // Koşula uyan art arda satırları okur
  function take<T>(from: number, read: (line: string) => T | null): T[] {
    const found: T[] = [];
    for (let i = from; i < lines.length; i++) {
      const value = read(lines[i]);
      if (value === null) break;
      found.push(value);
    }
    return found;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    const heading = HEADING.exec(line);

    if (fence) {
      endParagraph();
      // Kapanışı unutulan kod yazının sonuna kadar sürer
      const code = take(i + 1, (next) => (/^\s*```\s*$/.test(next) ? null : next));
      blocks.push({ kind: "code", code: code.join("\n"), language: fence[1] || null });
      i += code.length + 1;
    } else if (heading) {
      endParagraph();
      blocks.push({ kind: "heading", level: heading[1].length, spans: parseInline(heading[2]) });
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      endParagraph();
      const number = NUMBER.exec(line);
      const items = take(i, (next) =>
        number ? (NUMBER.exec(next)?.[2] ?? null) : (BULLET.exec(next)?.[1] ?? null)
      );
      blocks.push({
        kind: "list",
        start: number ? Number(number[1]) : null,
        items: items.map(parseInline),
      });
      i += items.length - 1;
    } else if (QUOTE.test(line)) {
      endParagraph();
      const quote = take(i, (next) => QUOTE.exec(next)?.[1] ?? null);
      blocks.push({ kind: "quote", spans: parseInline(quote.join("\n")) });
      i += quote.length - 1;
    } else if (line.trim() === "") {
      endParagraph();
    } else {
      paragraph.push(line.trim());
    }
  }
  endParagraph();
  return blocks;
}

// Uzunluk sınırları, kapanmayan binlerce işarette aramanın yavaşlamasını önlüyor
const INLINE = new RegExp(
  [
    "`([^`\\n]{1,500})`",
    "\\[([^\\]\\n]{1,300})\\]\\(([^\\s()]{1,2000}(?:\\([^\\s()]{0,200}\\)[^\\s()]{0,2000})?)\\)",
    "\\*\\*([^*\\n]{1,1000})\\*\\*",
    "(https?:\\/\\/[^\\s<>\"]{1,2000})",
  ].join("|"),
  "g"
);

export function parseInline(text: string): Span[] {
  const spans: Span[] = [];
  let plain = "";
  let end = 0;

  function add(span: Span) {
    if (plain) spans.push({ text: plain });
    plain = "";
    spans.push(span);
  }

  for (const match of text.matchAll(INLINE)) {
    const [whole, code, label, address, bold, bare] = match;
    plain += text.slice(end, match.index);
    end = match.index + whole.length;

    if (code) {
      add({ text: code, code: true });
    } else if (bold) {
      add({ text: bold, bold: true });
    } else {
      // Cümlenin noktası adrese dahil değil
      const shown = bare ? bare.replace(/[.,;:!?)\]]+$/, "") : label;
      const href = safeHref(bare ? shown : address);
      if (href) add({ text: shown, href });
      else plain += whole;
      if (href && bare) plain += bare.slice(shown.length);
    }
  }

  plain += text.slice(end);
  if (plain) spans.push({ text: plain });
  return spans;
}

// Yalnızca web adresleri bağlantı olur; "javascript:" gibi adresler yazı olarak kalır
export function safeHref(address: string): string | null {
  try {
    const url = new URL(address);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

// Dakikada yaklaşık 200 kelime
export function readingMinutes(source: string): number {
  return Math.max(1, Math.round(source.split(/\s+/).filter(Boolean).length / 200));
}

export type Selection = { start: number; end: number };
export type Format = "heading" | "bold" | "list" | "link" | "code";

// Yazma ekranındaki düğmeler: işareti seçili yere ekler, imleci yazılacak yere koyar
export function applyFormat(
  text: string,
  { start, end }: Selection,
  format: Format
): { text: string; selection: Selection } {
  const before = text.slice(0, start);
  const chosen = text.slice(start, end);
  const after = text.slice(end);
  const result = (open: string, middle: string, close: string) => ({
    text: before + open + middle + close + after,
    selection: {
      start: before.length + open.length,
      end: before.length + open.length + middle.length,
    },
  });

  if (format === "bold") return result("**", chosen || "kalın", "**");
  if (format === "link") {
    const added = result(`[${chosen || "metin"}](`, "https://", ")");
    // İmleç adresin sonunda dursun
    return { ...added, selection: { start: added.selection.end, end: added.selection.end } };
  }
  if (format === "code") {
    const lead = before === "" || before.endsWith("\n") ? "" : "\n";
    return result(`${lead}\`\`\`\n`, chosen || "kod", "\n```\n");
  }

  // Başlık ve liste satırın başına yazılır
  const lineStart = before.lastIndexOf("\n") + 1;
  const mark = format === "heading" ? "## " : "- ";
  const lines = text.slice(lineStart, end).split("\n");
  const marked = (format === "list" ? lines : [lines.join(" ")]).map((line) => mark + line);
  const added = marked.join("\n");
  return {
    text: text.slice(0, lineStart) + added + after,
    selection: { start: lineStart + added.length, end: lineStart + added.length },
  };
}
