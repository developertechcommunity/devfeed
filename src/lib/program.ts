import { TOO_FAST } from "@/lib/safety";
import { supabase } from "@/lib/supabase";
import { clockTime } from "@/lib/time";
import type { QuestionRow, SessionRow, SpeakerInput } from "@/types/db";

// Sınırlar supabase/013_program_questions_saved.sql ile aynı
export const MAX_SESSION_TITLE = 160;
export const MAX_SESSION_DESCRIPTION = 2000;
export const MAX_SPEAKERS = 10;
export const MAX_SPEAKER_NAME = 80;
export const MIN_QUESTION = 3;
export const MAX_QUESTION = 500;

// Konuşma sürerken sorular ve oylar kendiliğinden yenilensin
export const QUESTION_REFRESH = 15_000;

export const programKeys = {
  all: ["program"] as const,
  event: (eventId: string) => ["program", "event", eventId] as const,
  session: (sessionId: string) => ["program", "session", sessionId] as const,
  questions: (sessionId: string) => ["program", "questions", sessionId] as const,
};

export async function fetchProgram(eventId: string): Promise<SessionRow[]> {
  const { data, error } = await supabase.rpc("get_event_sessions", { p_event_id: eventId });
  if (error) throw error;
  return data ?? [];
}

export async function fetchSession(sessionId: string): Promise<SessionRow | null> {
  const { data, error } = await supabase.rpc("get_event_sessions", {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data?.[0] ?? null;
}

export async function saveSession(values: {
  sessionId: string | null;
  eventId: string;
  title: string;
  description: string;
  startsAt: Date;
  endsAt: Date | null;
  speakers: SpeakerInput[];
}) {
  const { data, error } = await supabase.rpc("save_session", {
    p_session_id: values.sessionId,
    p_event_id: values.eventId,
    p_title: values.title.trim(),
    p_description: values.description.trim() || null,
    p_starts_at: values.startsAt.toISOString(),
    p_ends_at: values.endsAt?.toISOString() ?? null,
    p_speakers: values.speakers.map(({ user_id, name }) => (user_id ? { user_id } : { name })),
  });
  if (error) throw new Error("Oturum kaydedilemedi. Tekrar dene.");
  if (data[0]?.status === "removed_member") {
    throw new Error(
      "Konuşmacılardan biri bu etkinlikten çıkarılmış. Önce Katılımcılar'dan yeniden izin ver."
    );
  }
}

export async function deleteSession(sessionId: string) {
  const { error } = await supabase.from("event_sessions").delete().eq("id", sessionId);
  if (error) throw error;
}

export async function leaveSpeakers(sessionId: string, userId: string) {
  const { error } = await supabase
    .from("session_speakers")
    .delete()
    .eq("session_id", sessionId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function fetchQuestions(sessionId: string): Promise<QuestionRow[]> {
  const { data, error } = await supabase.rpc("get_session_questions", {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data ?? [];
}

const ASK_ERRORS = {
  suspended: "Yazman durduruldu, soru soramazsın.",
  too_fast: TOO_FAST,
  too_many: "Bir oturumda en çok 10 soru sorabilirsin.",
};

export async function askQuestion(sessionId: string, content: string) {
  const { data, error } = await supabase.rpc("ask_question", {
    p_session_id: sessionId,
    p_content: content.trim(),
  });
  if (error) throw new Error("Soru gönderilemedi. Tekrar dene.");
  if (data !== "asked") throw new Error(ASK_ERRORS[data]);
}

export async function setQuestionVote(questionId: string, userId: string, on: boolean) {
  if (on) {
    const { error } = await supabase
      .from("question_votes")
      .insert({ question_id: questionId, user_id: userId });
    // 23505: başka bir cihazdan zaten oy verilmiş, istenen durum bu
    if (error && error.code !== "23505") throw error;
    return;
  }

  const { error } = await supabase
    .from("question_votes")
    .delete()
    .eq("question_id", questionId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function setQuestionAnswered(questionId: string, on: boolean) {
  const { error } = await supabase.rpc("set_question_answered", {
    p_question_id: questionId,
    p_on: on,
  });
  if (error) throw error;
}

export async function deleteQuestion(questionId: string) {
  const { error } = await supabase.from("session_questions").delete().eq("id", questionId);
  if (error) throw error;
}

// "13:00" ya da "13:00 - 13:40"
export function sessionTime({ starts_at, ends_at }: SessionRow): string {
  return ends_at ? `${clockTime(starts_at)} - ${clockTime(ends_at)}` : clockTime(starts_at);
}

export function isLive({ starts_at, ends_at }: SessionRow): boolean {
  const now = Date.now();
  return (
    ends_at !== null &&
    new Date(starts_at).getTime() <= now &&
    now < new Date(ends_at).getTime()
  );
}
