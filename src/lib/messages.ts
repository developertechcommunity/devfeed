import type { QueryClient } from "@tanstack/react-query";

import { notificationKeys } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import type { ConversationRow, MessageRow, MessageStatus, SendStatus } from "@/types/db";

// Sınırlar supabase/011_messages.sql ile aynı
export const MAX_MESSAGE = 2000;
export const MESSAGE_PAGE_SIZE = 30;
export const CONVERSATION_PAGE_SIZE = 30;

// Konuşma açıkken yeni mesaj olup olmadığına bu aralıkla bakılıyor
export const MESSAGE_CHECK_MS = 5_000;

export const messageKeys = {
  all: ["messages"] as const,
  list: ["messages", "list"] as const,
  unread: ["messages", "unread"] as const,
  open: ["messages", "open"] as const,
  with: (userId: string) => ["messages", "with", userId] as const,
  status: (userId: string) => ["messages", "status", userId] as const,
};

export type ConversationInfo = { status: MessageStatus; last_message_at: string | null };

export async function fetchConversation(userId: string): Promise<ConversationInfo> {
  const { data, error } = await supabase.rpc("get_conversation", { p_user_id: userId });
  if (error) throw error;
  return data[0];
}

export async function fetchMessagePage(
  userId: string,
  before: string | null
): Promise<MessageRow[]> {
  const { data, error } = await supabase.rpc("get_messages", {
    p_user_id: userId,
    p_limit: MESSAGE_PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchConversationPage(
  before: string | null
): Promise<ConversationRow[]> {
  const { data, error } = await supabase.rpc("get_conversations", {
    p_limit: CONVERSATION_PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchUnreadConversations(): Promise<number> {
  const { data, error } = await supabase.rpc("unread_conversation_count");
  if (error) throw error;
  return data ?? 0;
}

export async function sendMessage(userId: string, content: string): Promise<SendStatus> {
  const { data, error } = await supabase.rpc("send_message", {
    p_user_id: userId,
    p_content: content,
  });
  if (error) throw error;
  return data;
}

export async function deleteMessage(messageId: string) {
  const { error } = await supabase.from("messages").delete().eq("id", messageId);
  if (error) throw error;
}

export async function clearConversation(userId: string) {
  const { error } = await supabase.rpc("clear_conversation", { p_user_id: userId });
  if (error) throw error;
}

// until: ekranda görünen en yeni mesajın zamanı
export async function markConversationRead(
  queryClient: QueryClient,
  userId: string,
  until: string
) {
  const { error } = await supabase.rpc("mark_conversation_read", {
    p_user_id: userId,
    p_until: until,
  });
  if (error) return;
  queryClient.invalidateQueries({ queryKey: messageKeys.list });
  queryClient.invalidateQueries({ queryKey: messageKeys.unread });
  queryClient.invalidateQueries({ queryKey: notificationKeys.all });
}

// Ayarını hiç değiştirmemiş üyenin satırı yok, mesajları açık
export async function fetchMessagesOpen(): Promise<boolean> {
  const { data, error } = await supabase
    .from("message_settings")
    .select("is_open")
    .maybeSingle();
  if (error) throw error;
  return data?.is_open ?? true;
}

export async function setMessagesOpen(on: boolean) {
  const { error } = await supabase.rpc("set_messages_open", { p_on: on });
  if (error) throw error;
}

// Yazamıyorsa nedeni
export function statusText(status: Exclude<SendStatus, "sent">, name: string): string {
  switch (status) {
    case "not_found":
      return "Bu kişi artık sana açık değil.";
    case "suspended":
      return "Yazman durduruldu. Eski mesajlarını okuyabilirsin.";
    case "my_off":
      return "Mesajların kapalı. Yazmak için Hesap ayarları'ndan aç.";
    case "no_tie":
      return "Yazışmak için aynı etkinliğe katılmış ya da birbirinizi takip ediyor olmanız gerekiyor. Açık ilanı olana herkes yazabilir.";
    case "off":
      return `${name} şu anda mesaj almıyor.`;
    case "too_fast":
      return "Çok hızlı yazıyorsun. Bir dakika sonra tekrar dene.";
    case "too_many_new":
      return "Son bir günde çok sayıda yeni kişiye yazdın. Daha sonra tekrar dene.";
  }
}
