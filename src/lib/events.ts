import { supabase } from "@/lib/supabase";
import type { Community, EventRow, EventSkill, UserSummary } from "@/types/db";

export const eventKeys = {
  all: ["events"] as const,
  list: ["events", "list"] as const,
  communities: ["events", "communities"] as const,
  detail: (eventId: string) => ["events", "detail", eventId] as const,
  attendees: (eventId: string, query: string, skill: string | null) =>
    ["events", "attendees", eventId, query, skill] as const,
  skills: (eventId: string) => ["events", "skills", eventId] as const,
  mine: (eventId: string) => ["events", "mine", eventId] as const,
  code: (eventId: string) => ["events", "code", eventId] as const,
};

export async function fetchEvents(): Promise<EventRow[]> {
  const { data, error } = await supabase.rpc("get_events");
  if (error) throw error;
  return data ?? [];
}

export async function fetchEvent(eventId: string): Promise<EventRow | null> {
  const { data, error } = await supabase.rpc("get_events", { p_event_id: eventId });
  if (error) throw error;
  return data?.[0] ?? null;
}

// Etkinlik ekleyebileceğim topluluklar. Şimdilik tek topluluk var, liste ileride büyüyebilir.
export async function fetchManagedCommunities(userId: string): Promise<Community[]> {
  const { data: memberships, error } = await supabase
    .from("community_members")
    .select("community_id")
    .eq("user_id", userId)
    .eq("role", "organizer");
  if (error) throw error;
  if (memberships.length === 0) return [];

  const { data, error: communityError } = await supabase
    .from("communities")
    .select("*")
    .in(
      "id",
      memberships.map((row) => row.community_id)
    );
  if (communityError) throw communityError;
  return data;
}

const JOIN_ERRORS = {
  wrong_code: "Kod yanlış. Etkinlikte paylaşılan kodu kontrol et.",
  too_many: "Çok fazla deneme yaptın. 15 dakika sonra tekrar dene.",
  not_found: "Bu etkinlik artık yok.",
  removed: "Organizatörler seni bu etkinlikten çıkardı, yeniden katılamazsın.",
};

export async function joinEvent(eventId: string, code: string): Promise<void> {
  const { data, error } = await supabase.rpc("join_event", {
    p_event_id: eventId,
    p_code: code.trim() || null,
  });
  if (error) throw new Error("Katılamadın. Tekrar dene.");
  if (data !== "joined") throw new Error(JOIN_ERRORS[data]);
}

// Etkinlik seçmeden, yalnızca kodla katılır ve etkinliğin kimliğini döner
export async function joinByCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc("join_by_code", { p_code: code.trim() });
  if (error || !data[0]) throw new Error("Etkinliğe katılamadın. Tekrar dene.");

  const { status, event_id } = data[0];
  if (status !== "joined") throw new Error(JOIN_ERRORS[status]);
  return event_id!;
}

export async function leaveEvent(eventId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("event_attendees")
    .delete()
    .eq("event_id", eventId)
    .eq("user_id", userId);
  if (error) throw error;
}

// Etkinlikten çıkmış kişinin sohbette ve sorularda kalan paylaşımları
export async function countMyContent(eventId: string): Promise<number> {
  const { data, error } = await supabase.rpc("my_event_content", { p_event_id: eventId });
  if (error) throw error;
  return data;
}

export async function deleteMyContent(eventId: string): Promise<void> {
  const { error } = await supabase.rpc("my_event_content", {
    p_event_id: eventId,
    p_delete: true,
  });
  if (error) throw error;
}

export const ATTENDEE_PAGE_SIZE = 30;
export type AttendeeRow = UserSummary & { joined_at: string };

// İlk katılan en üstte; imleç son satırın katılma zamanı
export async function fetchAttendees(
  eventId: string,
  query: string,
  skill: string | null,
  after: string | null
): Promise<AttendeeRow[]> {
  const { data, error } = await supabase.rpc("get_event_attendees", {
    p_event_id: eventId,
    p_query: query || null,
    p_skill: skill,
    p_limit: ATTENDEE_PAGE_SIZE,
    p_after: after,
  });
  if (error) throw error;
  return data ?? [];
}

// Katılımcıların en çok yazdığı teknolojiler, süzme düğmeleri için
export async function fetchEventSkills(eventId: string): Promise<EventSkill[]> {
  const { data, error } = await supabase.rpc("get_event_skills", { p_event_id: eventId });
  if (error) throw error;
  return data ?? [];
}

export async function fetchEventCode(eventId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("event_codes")
    .select("code")
    .eq("event_id", eventId)
    .maybeSingle();
  if (error) throw error;
  return data?.code ?? null;
}
