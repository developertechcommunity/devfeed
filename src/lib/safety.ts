import type { QueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type {
  ReportAction,
  ReportKind,
  ReportReason,
  ReportRow,
  UserSummary,
} from "@/types/db";

export const safetyKeys = {
  reports: ["reports"] as const,
  reportList: ["reports", "list"] as const,
  reportCount: ["reports", "count"] as const,
  blocked: ["blocked"] as const,
  suspension: (userId: string) => ["suspension", userId] as const,
};

export const REASONS: { id: ReportReason; title: string }[] = [
  { id: "spam", title: "Reklam ya da spam" },
  { id: "harassment", title: "Taciz, hakaret ya da tehdit" },
  { id: "inappropriate", title: "Uygunsuz içerik" },
  { id: "other", title: "Başka bir neden" },
];

export const MAX_REPORT_NOTE = 500;

export async function reportContent(
  kind: ReportKind,
  targetId: string,
  reason: ReportReason,
  note: string
) {
  const { error } = await supabase.rpc("report_content", {
    p_kind: kind,
    p_target_id: targetId,
    p_reason: reason,
    p_note: note.trim() || null,
  });
  if (error) throw error;
}

export async function fetchOpenReports(): Promise<ReportRow[]> {
  const { data, error } = await supabase.rpc("get_open_reports");
  if (error) throw error;
  return data ?? [];
}

// Organizatör olmayanlar için null
export async function fetchOpenReportCount(): Promise<number | null> {
  const { data, error } = await supabase.rpc("open_report_count");
  if (error) throw error;
  return data;
}

export async function resolveReport(report: ReportRow, action: ReportAction) {
  const { error } = await supabase.rpc("resolve_report", {
    p_kind: report.target_kind,
    p_target_id: report.target_id,
    p_action: action,
  });
  if (error) throw error;
}

export async function fetchBlockedUsers(): Promise<UserSummary[]> {
  const { data, error } = await supabase.rpc("get_blocked_users");
  if (error) throw error;
  return data ?? [];
}

export async function blockUser(myId: string, userId: string) {
  const { error } = await supabase
    .from("blocks")
    .insert({ blocker_id: myId, blocked_id: userId });
  // 23505: zaten engellenmiş, istenen durum bu
  if (error && error.code !== "23505") throw error;
}

export async function unblockUser(myId: string, userId: string) {
  const { error } = await supabase
    .from("blocks")
    .delete()
    .eq("blocker_id", myId)
    .eq("blocked_id", userId);
  if (error) throw error;
}

// Kendi kaydını herkes, başkalarınınkini yalnızca genel akışa bakan organizatörler okuyabilir
export async function fetchSuspended(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("suspensions")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function liftSuspension(userId: string) {
  const { error } = await supabase.from("suspensions").delete().eq("user_id", userId);
  if (error) throw error;
}

// Engel değişince akış, yorumlar, listeler ve bildirimlerin hepsi değişiyor
export function refreshEverything(queryClient: QueryClient) {
  queryClient.removeQueries({ type: "inactive" });
  return queryClient.invalidateQueries();
}

export const TOO_FAST = "Çok hızlı yazıyorsun. Bir dakika sonra tekrar dene.";

// Gönderi ve yorum eklenemeyince gösterilen metin
export function writeErrorMessage(
  error: { code?: string; message?: string },
  fallback: string
): string {
  // supabase/015_review.sql içindeki dakikalık sınır
  if (error.message === "too_fast") return TOO_FAST;
  // 42501: veritabanı izin vermedi
  return error.code === "42501"
    ? "Şu anda burada paylaşım yapamıyorsun. Yazman durdurulduysa profilinde görünür."
    : fallback;
}
