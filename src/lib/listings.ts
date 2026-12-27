import { writeErrorMessage } from "@/lib/safety";
import { supabase } from "@/lib/supabase";
import type { ListingGroup, ListingKind, ListingRow } from "@/types/db";

// Sınırlar supabase/016_feedback_listings.sql ile aynı
export const MIN_LISTING_TITLE = 5;
export const MAX_LISTING_TITLE = 120;
export const MIN_LISTING_BODY = 20;
export const MAX_LISTING_BODY = 3000;
export const MAX_LISTING_PLACE = 80;
export const MAX_LISTING_URL = 500;
export const LISTING_DAYS = 30;
export const LISTING_PAGE_SIZE = 20;

// "mine": kendi ilanlarım, kapalı olanlar da
export type ListingFilter = ListingGroup | "all" | "mine";

export const listingKeys = {
  all: ["listings"] as const,
  list: (filter: ListingFilter, query: string) => ["listings", "list", filter, query] as const,
  detail: (id: string) => ["listings", "detail", id] as const,
};

export const LISTING_KINDS: { id: ListingKind; title: string; tag: string }[] = [
  { id: "job_offer", title: "İş veriyorum", tag: "İş ilanı" },
  { id: "job_seek", title: "İş arıyorum", tag: "İş arıyor" },
  { id: "internship_offer", title: "Stajyer arıyorum", tag: "Staj ilanı" },
  { id: "internship_seek", title: "Staj arıyorum", tag: "Staj arıyor" },
  { id: "project", title: "Proje arkadaşı arıyorum", tag: "Proje arkadaşı arıyor" },
];

export const listingTag = (kind: ListingKind) =>
  LISTING_KINDS.find((item) => item.id === kind)?.tag ?? "İlan";

export async function fetchListingPage(
  filter: ListingFilter,
  query: string,
  before: string | null
): Promise<ListingRow[]> {
  const { data, error } = await supabase.rpc("get_listings", {
    p_group: filter === "all" || filter === "mine" ? null : filter,
    p_mine: filter === "mine",
    p_query: query || null,
    p_limit: LISTING_PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchListing(id: string): Promise<ListingRow | null> {
  const { data, error } = await supabase.rpc("get_listings", { p_id: id });
  if (error) throw error;
  return data?.[0] ?? null;
}

const SUSPENDED = "Yazman durduruldu, ilan veremezsin.";
const SAVE_ERRORS = {
  suspended: SUSPENDED,
  too_many: "Aynı anda en çok 5 açık ilanın olabilir. Önce birini kapat.",
  too_fast: "Bir günde en çok 10 ilan verebilirsin. Yarın tekrar dene.",
};

export async function saveListing(
  id: string | null,
  values: {
    kind: ListingKind;
    title: string;
    body: string;
    place: string;
    skills: string[];
    url: string;
  }
): Promise<string> {
  const { data, error } = await supabase.rpc("save_listing", {
    p_id: id,
    p_kind: values.kind,
    p_title: values.title.trim(),
    p_body: values.body.trim(),
    p_place: values.place.trim() || null,
    p_skills: values.skills,
    p_url: values.url || null,
  });
  const row = data?.[0];
  if (error || !row) {
    throw new Error(writeErrorMessage(error ?? {}, "İlan kaydedilemedi. Tekrar dene."));
  }
  if (row.status !== "saved") throw new Error(SAVE_ERRORS[row.status]);
  return row.id!;
}

// Açık ilanda süreyi 30 gün uzatır, kapalıda yeniden açar; false kapatır
export async function setListingOpen(id: string, open: boolean) {
  const { data, error } = await supabase.rpc("set_listing_open", { p_id: id, p_open: open });
  if (error) throw new Error("İşlem yapılamadı. Tekrar dene.");
  if (data !== "done") throw new Error(SAVE_ERRORS[data]);
}

export async function deleteListing(id: string) {
  const { error } = await supabase.rpc("delete_listing", { p_id: id });
  if (error) throw new Error("İlan silinemedi. Tekrar dene.");
}

// "sirket.com/basvuru" yazılınca başına https:// koyar. Boşsa "", adrese benzemiyorsa null.
export function listingUrl(text: string): string | null {
  const typed = text.trim();
  if (!typed) return "";
  const url = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  return url.length <= MAX_LISTING_URL && /^https?:\/\/[^\s/@]+\.[^\s/@]{2,}(\/\S*|\?\S*)?$/i.test(url)
    ? url
    : null;
}

export const urlHost = (url: string) => url.replace(/^https?:\/\//i, "").split(/[/?#]/)[0];

export function daysLeft(iso: string): number {
  return Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / (24 * 60 * 60 * 1000)));
}
