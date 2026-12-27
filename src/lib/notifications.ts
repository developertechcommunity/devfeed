import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { NotificationRow } from "@/types/db";

export const NOTIFICATION_PAGE_SIZE = 30;

export const notificationKeys = {
  all: ["notifications"] as const,
  list: ["notifications", "list"] as const,
  unread: ["notifications", "unread"] as const,
};

export type NotificationPages = InfiniteData<NotificationRow[], string | null>;

export async function fetchNotificationPage(
  before: string | null
): Promise<NotificationRow[]> {
  let query = supabase.from("notification_rows").select("*");
  if (before) query = query.lt("created_at", before);

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(NOTIFICATION_PAGE_SIZE);
  if (error) throw error;
  return data;
}

export async function fetchUnreadCount(): Promise<number> {
  const { count, error } = await supabase
    .from("notification_rows")
    .select("*", { count: "exact", head: true })
    .eq("is_read", false);
  if (error) throw error;
  return count ?? 0;
}

// Ekranda görünmüş olan bildirimleri okundu yapar
export async function markSeenAsRead(queryClient: QueryClient) {
  const list = queryClient.getQueryData<NotificationPages>(notificationKeys.list);
  const rows = list?.pages.flat() ?? [];
  if (!list || rows.every((row) => row.is_read)) return;

  queryClient.setQueryData<NotificationPages>(notificationKeys.list, {
    ...list,
    pages: list.pages.map((page) => page.map((row) => ({ ...row, is_read: true }))),
  });
  queryClient.setQueryData(notificationKeys.unread, 0);

  const { error } = await supabase.rpc("mark_notifications_read", {
    p_until: rows[0].created_at,
  });
  // Kaydedilemediyse sayı ve liste sunucudaki haline dönsün
  if (error) queryClient.invalidateQueries({ queryKey: notificationKeys.all });
}
