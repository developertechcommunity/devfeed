// Etkinlik tarihleri cihazın saat diliminde yazılır ve okunur.

const pad = (value: number) => String(value).padStart(2, "0");

export function formatEventDate(iso: string): string {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function toDateField(date: Date): string {
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

export function toTimeField(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// "27.09.2026" ve "13:00" alanlarını tarihe çevirir; geçersizse null döner
export function parseEventDate(dateText: string, timeText: string): Date | null {
  const day = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(dateText.trim());
  const time = /^(\d{1,2}):(\d{2})$/.exec(timeText.trim());
  if (!day || !time) return null;

  const [d, m, y] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const [hour, minute] = [Number(time[1]), Number(time[2])];
  const date = new Date(y, m - 1, d, hour, minute);

  // Date 31.02'yi sessizce marta kaydırıyor, girilenle aynı mı diye bakıyoruz
  const same =
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d &&
    date.getHours() === hour &&
    date.getMinutes() === minute;
  return same ? date : null;
}
