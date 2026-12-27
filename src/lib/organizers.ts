import { supabase } from "@/lib/supabase";
import type { OrganizerRow, UserSummary } from "@/types/db";

export const organizerKeys = {
  team: (communityId: string) => ["organizers", communityId] as const,
  removed: (eventId: string) => ["events", "removed", eventId] as const,
  suspended: ["suspension", "list"] as const,
};

export async function fetchOrganizers(communityId: string): Promise<OrganizerRow[]> {
  const { data, error } = await supabase.rpc("get_organizers", {
    p_community_id: communityId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function setOrganizer(communityId: string, userId: string, on: boolean) {
  const { data, error } = await supabase.rpc("set_organizer", {
    p_community_id: communityId,
    p_user_id: userId,
    p_on: on,
  });
  if (error) throw new Error("İşlem yapılamadı. Tekrar dene.");
  if (data === "suspended") {
    throw new Error("Bu kişinin yazması durdurulmuş. Önce Şikâyetler'den yeniden yazmasını aç.");
  }
}

export async function removeAttendee(eventId: string, userId: string) {
  const { data, error } = await supabase.rpc("remove_attendee", {
    p_event_id: eventId,
    p_user_id: userId,
  });
  if (error) throw new Error("Çıkarılamadı. Tekrar dene.");
  if (data === "organizer") throw new Error("Organizatörler etkinlikten çıkarılamaz.");
}

export async function fetchRemovedAttendees(eventId: string): Promise<UserSummary[]> {
  const { data, error } = await supabase.rpc("get_removed_attendees", {
    p_event_id: eventId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function allowAttendee(eventId: string, userId: string) {
  const { error } = await supabase.rpc("allow_attendee", {
    p_event_id: eventId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function fetchSuspendedUsers(): Promise<UserSummary[]> {
  const { data, error } = await supabase.rpc("get_suspended_users");
  if (error) throw error;
  return data ?? [];
}
