import { supabase } from "@/lib/supabase";
import type { FeedbackResults, MyFeedback } from "@/types/db";

export const MAX_FEEDBACK = 500;
// supabase/016_feedback_listings.sql: daha azında organizatör yalnızca sayıyı görür
export const MIN_FEEDBACK = 3;

export const RATINGS = ["Çok kötü", "Kötü", "Fena değil", "İyi", "Çok iyi"];

export const feedbackKeys = {
  all: ["feedback"] as const,
  mine: (eventId: string) => ["feedback", "mine", eventId] as const,
  results: (eventId: string) => ["feedback", "results", eventId] as const,
};

export async function fetchMyFeedback(eventId: string): Promise<MyFeedback | null> {
  const { data, error } = await supabase
    .from("event_feedback")
    .select("rating, comment")
    .eq("event_id", eventId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

const ERRORS = {
  not_attendee: "Yalnızca etkinliğe katılanlar değerlendirebilir.",
  not_started: "Etkinlik başlayınca değerlendirebilirsin.",
  suspended: "Yazman durduruldu, değerlendirme yapamazsın.",
};

export async function saveFeedback(eventId: string, rating: number, comment: string) {
  const { data, error } = await supabase.rpc("save_event_feedback", {
    p_event_id: eventId,
    p_rating: rating,
    p_comment: comment.trim() || null,
  });
  if (error) throw new Error("Gönderilemedi. Tekrar dene.");
  if (data !== "saved") throw new Error(ERRORS[data]);
}

export async function deleteMyFeedback(eventId: string) {
  const { error } = await supabase.from("event_feedback").delete().eq("event_id", eventId);
  if (error) throw new Error("Silinemedi. Tekrar dene.");
}

export async function fetchFeedback(eventId: string): Promise<FeedbackResults> {
  const { data, error } = await supabase.rpc("get_event_feedback", { p_event_id: eventId });
  if (error) throw error;
  return data[0];
}

export async function removeFeedbackComment(id: string) {
  const { error } = await supabase.rpc("remove_feedback_comment", { p_feedback_id: id });
  if (error) throw error;
}
