import { Linking, Platform } from "react-native";

import { webLink } from "@/lib/share";
import type { EventRow, SessionRow } from "@/types/db";

const HOUR = 60 * 60 * 1000;

// Etkinliğin bitiş saati yok: programdaki son oturumun sonu, program yoksa iki saat sonrası
export function eventEnd(event: EventRow, sessions: SessionRow[]): Date {
  const start = new Date(event.starts_at).getTime();
  const last = Math.max(
    start,
    ...sessions.map(({ starts_at, ends_at }) =>
      ends_at ? new Date(ends_at).getTime() : new Date(starts_at).getTime() + HOUR / 2
    )
  );
  return new Date(last > start ? last : start + 2 * HOUR);
}

// 20270305T100000Z
const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

const escapeText = (text: string) =>
  text.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

// Takvim dosyasında satır en çok 75 bayt; Türkçe harfler iki bayt tuttuğu için erken kesiliyor
function fold(line: string): string {
  const letters = Array.from(line);
  const parts: string[] = [];
  while (letters.length) parts.push(letters.splice(0, 36).join(""));
  return parts.join("\r\n ");
}

function details(event: EventRow): string {
  return [event.description, webLink(`/event/${event.id}`)].filter(Boolean).join("\n\n");
}

export function calendarFile(event: EventRow, end: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DevFeed//TR",
    "BEGIN:VEVENT",
    `UID:${event.id}@devfeed`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(new Date(event.starts_at))}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escapeText(event.title)}`,
    event.venue ? `LOCATION:${escapeText(event.venue)}` : null,
    details(event) ? `DESCRIPTION:${escapeText(details(event))}` : null,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.flatMap((line) => (line ? [fold(line)] : [])).join("\r\n") + "\r\n";
}

export function googleCalendarUrl(event: EventRow, end: Date): string {
  const fields = {
    action: "TEMPLATE",
    text: event.title,
    dates: `${stamp(new Date(event.starts_at))}/${stamp(end)}`,
    details: details(event).slice(0, 1000),
    location: event.venue ?? "",
  };
  const query = Object.entries(fields)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return `https://calendar.google.com/calendar/render?${query}`;
}

// Bilgisayar ve iPhone takvim dosyasını doğrudan açıyor. Android tarayıcısı ve telefon
// uygulaması için Google Takvim'in ekleme sayfası açılıyor; ek paket ve izin gerekmiyor.
export const opensFile =
  Platform.OS === "web" && !/android/i.test(window.navigator.userAgent);

export async function addToCalendar(event: EventRow, sessions: SessionRow[]) {
  const end = eventEnd(event, sessions);
  if (!opensFile) {
    await Linking.openURL(googleCalendarUrl(event, end));
    return;
  }

  const file = new Blob([calendarFile(event, end)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "etkinlik.ics";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
