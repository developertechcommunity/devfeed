// Sınırlar supabase/010_photos_skills.sql içindeki kontrolle aynı
export const MAX_SKILLS = 10;
export const MAX_SKILL_LENGTH = 30;

// Yazarken öneriliyor; listede olmayan da eklenebilir. Aynı teknolojiyi herkes aynı
// yazarsa etkinlikte süzmek işe yarıyor.
const KNOWN = [
  "JavaScript", "TypeScript", "React", "React Native", "Next.js", "Vue", "Angular", "Svelte",
  "Node.js", "Python", "Django", "FastAPI", "Java", "Spring", "Kotlin", "Swift", "Flutter",
  "C#", ".NET", "Go", "Rust", "C++", "PHP", "Laravel", "Ruby", "SQL", "PostgreSQL", "MongoDB",
  "Redis", "Docker", "Kubernetes", "AWS", "Azure", "Google Cloud", "Linux", "DevOps",
  "Makine öğrenmesi", "Yapay zekâ", "Veri bilimi", "Siber güvenlik", "Oyun geliştirme", "Unity",
  "Gömülü sistemler", "UI/UX", "Figma", "Test otomasyonu", "Supabase", "Firebase",
];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function addSkill(skills: string[], text: string): string[] {
  const typed = text.trim().replace(/\s+/g, " ").slice(0, MAX_SKILL_LENGTH).trim();
  if (!typed || skills.length >= MAX_SKILLS || skills.some((item) => same(item, typed))) {
    return skills;
  }
  return [...skills, KNOWN.find((item) => same(item, typed)) ?? typed];
}

// Virgülle ayrılanlar eklenir, son virgülden sonrası yazılmaya devam eder
export function splitSkills(skills: string[], text: string): { skills: string[]; rest: string } {
  const parts = text.split(",");
  const rest = parts.pop()!.trimStart();
  return { skills: parts.reduce(addSkill, skills), rest };
}

export function suggestSkills(skills: string[], text: string): string[] {
  const typed = text.trim().toLowerCase();
  return KNOWN.filter(
    (item) =>
      !skills.some((skill) => same(skill, item)) &&
      (typed === "" || item.toLowerCase().includes(typed))
  ).slice(0, 8);
}
