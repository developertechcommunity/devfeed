// Kod parçaları için küçük bir söz dizimi renklendirici.
// Tam bir ayrıştırıcı değil: yorum, metin, sayı, anahtar kelime ve çağrıları ayırt eder.
// Tanımadığı dilde kodu olduğu gibi bırakır.

export type TokenKind = "plain" | "comment" | "string" | "number" | "keyword" | "call";
export type Token = { kind: TokenKind; text: string };

type Language = {
  comments: string[];
  strings: string[];
  keywords: Set<string>;
  ignoreCase?: boolean;
};

const words = (list: string) => new Set(list.split(" "));

const SLASH = "\\/\\/[^\\n]*";
const HASH = "#[^\\n]*";
const DASH = "--[^\\n]*";
const BLOCK = "\\/\\*[\\s\\S]*?(?:\\*\\/|$)";

const DOUBLE = '"(?:\\\\.|[^"\\\\\\n])*"';
const SINGLE = "'(?:\\\\.|[^'\\\\\\n])*'";
const BACKTICK = "`(?:\\\\[\\s\\S]|[^`\\\\])*(?:`|$)";
const TRIPLE = '"""[\\s\\S]*?(?:"""|$)';
const TRIPLE_SINGLE = "'''[\\s\\S]*?(?:'''|$)";
const CHAR = "'(?:\\\\[^\\n]|[^'\\\\\\n])'";

const JAVASCRIPT: Language = {
  comments: [SLASH, BLOCK],
  strings: [DOUBLE, SINGLE, BACKTICK],
  keywords: words(
    "as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in instanceof interface keyof let new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while yield"
  ),
};

const LANGUAGES: Record<string, Language> = {
  javascript: JAVASCRIPT,
  python: {
    comments: [HASH],
    strings: [TRIPLE, TRIPLE_SINGLE, DOUBLE, SINGLE],
    keywords: words(
      "and as assert async await break case class continue def del elif else except False finally for from global if import in is lambda match None nonlocal not or pass raise return self True try while with yield"
    ),
  },
  go: {
    comments: [SLASH, BLOCK],
    strings: [DOUBLE, CHAR, BACKTICK],
    keywords: words(
      "any bool break byte case chan const continue default defer else error fallthrough false float64 for func go goto if import int int64 interface map nil package range return rune select string struct switch true type var"
    ),
  },
  php: {
    comments: [SLASH, HASH, BLOCK],
    strings: [DOUBLE, SINGLE],
    keywords: words(
      "abstract array as break case catch class const continue default do echo else elseif extends false final finally fn for foreach function if implements include interface match namespace new null private protected public readonly require return static switch throw trait true try use var while"
    ),
  },
  java: {
    comments: [SLASH, BLOCK],
    strings: [TRIPLE, DOUBLE, CHAR],
    keywords: words(
      "abstract boolean break byte case catch char class const continue default do double else enum extends false final finally float for if implements import instanceof int interface long new null override package private protected public record return short static super switch this throw throws true try var void while"
    ),
  },
  csharp: {
    comments: [SLASH, BLOCK],
    strings: [TRIPLE, DOUBLE, CHAR],
    keywords: words(
      "abstract as async await base bool break case catch class const continue decimal default do double else enum false finally float for foreach get if in int interface internal is long namespace new null object out override private protected public readonly record ref return sealed set static string struct switch this throw true try using var virtual void while"
    ),
  },
  c: {
    comments: [SLASH, BLOCK],
    strings: [DOUBLE, CHAR],
    keywords: words(
      "auto bool break case catch char class const constexpr continue default delete do double else enum extern false float for if include define inline int long namespace new nullptr NULL private protected public return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void while"
    ),
  },
  rust: {
    comments: [SLASH, BLOCK],
    strings: [DOUBLE, CHAR],
    keywords: words(
      "as async await bool break const continue crate dyn else enum extern false fn for i32 i64 if impl in let loop match mod move mut pub ref return self Self static str String struct super trait true type u32 u64 unsafe use usize where while"
    ),
  },
  kotlin: {
    comments: [SLASH, BLOCK],
    strings: [TRIPLE, DOUBLE, CHAR],
    keywords: words(
      "as break by class companion continue data do else enum false final for fun if import in init interface internal is lateinit null object open override package private protected public return sealed super suspend this throw true try typealias val var when while"
    ),
  },
  swift: {
    comments: [SLASH, BLOCK],
    strings: [TRIPLE, DOUBLE],
    keywords: words(
      "as async await break case catch class continue default defer do else enum extension false fileprivate final for func guard if import in init inout internal is let nil override private protocol public return self Self static struct super switch throw throws true try var where while"
    ),
  },
  ruby: {
    comments: [HASH],
    strings: [DOUBLE, SINGLE],
    keywords: words(
      "alias and begin break case class def do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield"
    ),
  },
  bash: {
    // "$#" ya da "a#b" yorum değil; # yalnızca kelime başında yorum açar
    comments: ["(?<![^\\s;])#[^\\n]*"],
    strings: [DOUBLE, "'[^']*'"],
    keywords: words(
      "break case continue do done echo elif else esac exit export fi for function if in local return set source then until while"
    ),
  },
  sql: {
    comments: [DASH, BLOCK],
    strings: ["'(?:''|[^'])*'", DOUBLE],
    ignoreCase: true,
    keywords: words(
      "add all alter and as asc begin between by case cascade check commit constraint create default delete desc distinct drop else end exists false foreign from full function group having if in index inner insert into is join key left like limit not null offset on or order outer primary references returns right rollback select set table then true union unique update using values view when where with"
    ),
  },
  json: { comments: [], strings: [DOUBLE], keywords: words("true false null") },
  css: { comments: [BLOCK], strings: [DOUBLE, SINGLE], keywords: new Set() },
};

const ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "javascript",
  tsx: "javascript",
  typescript: "javascript",
  node: "javascript",
  svelte: "javascript",
  vue: "javascript",
  py: "python",
  golang: "go",
  "c#": "csharp",
  cs: "csharp",
  "c++": "c",
  cpp: "c",
  rs: "rust",
  kt: "kotlin",
  rb: "ruby",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  postgres: "sql",
  postgresql: "sql",
  mysql: "sql",
  scss: "css",
};

const NUMBER = "0[xXbBoO][\\da-fA-F_]+|\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?";
const WORD = "[\\p{L}_$][\\p{L}\\p{N}_$]*";

// Her dilin deseni bir kez derlensin
const patterns = new Map<Language, RegExp>();

function patternFor(language: Language): RegExp {
  let pattern = patterns.get(language);
  if (!pattern) {
    // Hiçbir şeyle eşleşmeyen (?!) dilde yorum olmadığında grubu boş bırakmamak için
    const comments = language.comments.join("|") || "(?!)";
    pattern = new RegExp(
      `(${comments})|(${language.strings.join("|")})|(${WORD})|(${NUMBER})`,
      "gu"
    );
    patterns.set(language, pattern);
  }
  return pattern;
}

function findLanguage(name?: string | null): Language | undefined {
  const key = name?.trim().toLowerCase() ?? "";
  const id = Object.hasOwn(ALIASES, key) ? ALIASES[key] : key;
  return Object.hasOwn(LANGUAGES, id) ? LANGUAGES[id] : undefined;
}

export function highlight(code: string, languageName?: string | null): Token[] {
  const language = findLanguage(languageName);
  if (!language) return [{ kind: "plain", text: code }];

  const tokens: Token[] = [];
  const push = (kind: TokenKind, text: string) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    // Yan yana aynı türden parçaları birleştir, ekranda daha az <Text> olsun
    if (last?.kind === kind) last.text += text;
    else tokens.push({ kind, text });
  };

  let end = 0;
  for (const match of code.matchAll(patternFor(language))) {
    const [text, comment, string, word] = match;
    push("plain", code.slice(end, match.index));
    end = match.index + text.length;

    if (comment) push("comment", text);
    else if (string) push("string", text);
    else if (word) {
      const lookup = language.ignoreCase ? word.toLowerCase() : word;
      if (language.keywords.has(lookup)) push("keyword", text);
      else push(code[end] === "(" ? "call" : "plain", text);
    } else push("number", text);
  }
  push("plain", code.slice(end));

  return tokens;
}
