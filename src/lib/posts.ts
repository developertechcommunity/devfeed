import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { FeedRow } from "@/types/db";

export const PAGE_SIZE = 20;
// Etkinlik sohbeti açıkken yarım dakikada bir yenileniyor
export const CHAT_REFRESH = 30_000;

// Bütün gönderi sorguları "posts" altında toplanıyor. Böylece bir beğeni ya da
// silme; akışta, profilde ve detay ekranında aynı anda güncellenebiliyor.
export const postKeys = {
  all: ["posts"] as const,
  feed: ["posts", "feed"] as const,
  following: ["posts", "following"] as const,
  author: (authorId: string) => ["posts", "author", authorId] as const,
  event: (eventId: string) => ["posts", "event", eventId] as const,
  // event ile başlıyor; sohbet yenilenince duyurular da yenilensin
  announcements: (eventId: string) =>
    ["posts", "event", eventId, "announcements"] as const,
  search: (query: string) => ["posts", "search", query] as const,
  saved: ["posts", "saved"] as const,
  detail: (postId: string) => ["posts", "detail", postId] as const,
};

export type PostPages = InfiniteData<FeedRow[], string | null>;
type PostCache = PostPages | FeedRow[] | FeedRow | null;

export async function fetchFeedPage(before: string | null): Promise<FeedRow[]> {
  const { data, error } = await supabase.rpc("get_feed", {
    p_limit: PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchFollowingPage(before: string | null): Promise<FeedRow[]> {
  const { data, error } = await supabase.rpc("get_following_feed", {
    p_limit: PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchAuthorPage(
  authorId: string,
  before: string | null
): Promise<FeedRow[]> {
  const { data, error } = await supabase.rpc("get_posts", {
    p_author_id: authorId,
    p_limit: PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchEventPage(
  eventId: string,
  before: string | null
): Promise<FeedRow[]> {
  const { data, error } = await supabase.rpc("get_event_posts", {
    p_event_id: eventId,
    p_limit: PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchAnnouncements(eventId: string): Promise<FeedRow[]> {
  const { data, error } = await supabase.rpc("get_event_announcements", {
    p_event_id: eventId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function setAnnouncement(postId: string, on: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_announcement", {
    p_post_id: postId,
    p_on: on,
  });
  if (error) throw error;
}

export async function searchPosts(
  query: string,
  before: string | null
): Promise<FeedRow[]> {
  const { data, error } = await supabase.rpc("search_posts", {
    p_query: query,
    p_limit: PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function fetchSavedPage(before: string | null): Promise<FeedRow[]> {
  const { data, error } = await supabase.rpc("get_saved_posts", {
    p_limit: PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

export async function savePost(postId: string, userId: string, on: boolean) {
  if (on) {
    const { error } = await supabase
      .from("saved_posts")
      .insert({ post_id: postId, user_id: userId });
    // 23505: zaten kaydedilmiş, istenen durum bu
    if (error && error.code !== "23505") throw error;
    return;
  }

  const { error } = await supabase
    .from("saved_posts")
    .delete()
    .eq("post_id", postId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function fetchPost(postId: string): Promise<FeedRow | null> {
  const { data, error } = await supabase.rpc("get_posts", { p_post_id: postId });
  if (error) throw error;
  return data?.[0] ?? null;
}

// Sayfa dolu geldiyse devamı olabilir; imleç son gönderinin zamanı
export function nextCursor(lastPage: FeedRow[]): string | undefined {
  return lastPage.length < PAGE_SIZE
    ? undefined
    : lastPage[lastPage.length - 1].created_at;
}

// Gönderi önbellekte neredeyse orada değiştirir; change null dönerse gönderiyi kaldırır
function patchPost(
  queryClient: QueryClient,
  postId: string,
  change: (row: FeedRow) => FeedRow | null
) {
  const patchRows = (rows: FeedRow[]) =>
    rows.flatMap((row) => {
      if (row.id !== postId) return [row];
      const next = change(row);
      return next ? [next] : [];
    });

  queryClient.setQueriesData<PostCache>({ queryKey: postKeys.all }, (cache) => {
    if (!cache) return cache;
    if (Array.isArray(cache)) return patchRows(cache);
    if ("pages" in cache) return { ...cache, pages: cache.pages.map(patchRows) };

    return cache.id === postId ? change(cache) : cache;
  });
}

export function setPostLiked(
  queryClient: QueryClient,
  postId: string,
  liked: boolean
) {
  patchPost(queryClient, postId, (row) =>
    row.liked_by_me === liked
      ? row
      : { ...row, liked_by_me: liked, like_count: row.like_count + (liked ? 1 : -1) }
  );
}

export function setPostSaved(queryClient: QueryClient, postId: string, savedAt: string | null) {
  patchPost(queryClient, postId, (row) => ({ ...row, saved_at: savedAt }));
}

export function changeCommentCount(
  queryClient: QueryClient,
  postId: string,
  delta: number
) {
  patchPost(queryClient, postId, (row) => ({
    ...row,
    comment_count: Math.max(0, row.comment_count + delta),
  }));
}

export function setPostContent(
  queryClient: QueryClient,
  postId: string,
  values: Pick<FeedRow, "content" | "code_snippet" | "code_language">
) {
  patchPost(queryClient, postId, (row) => {
    const changed =
      row.content !== values.content ||
      row.code_snippet !== values.code_snippet ||
      row.code_language !== values.code_language;
    return changed ? { ...row, ...values, edited_at: new Date().toISOString() } : row;
  });
}

export function removePost(queryClient: QueryClient, postId: string) {
  patchPost(queryClient, postId, () => null);
}

// Detay ekranı açılırken listede zaten duran gönderiyi hemen göstermek için
export function findCachedPost(
  queryClient: QueryClient,
  postId: string
): FeedRow | undefined {
  const caches = queryClient.getQueriesData<PostCache>({ queryKey: postKeys.all });

  for (const [, cache] of caches) {
    if (!cache) continue;
    const rows = Array.isArray(cache)
      ? cache
      : "pages" in cache
        ? cache.pages.flat()
        : [cache];
    const found = rows.find((row) => row.id === postId);
    if (found) return found;
  }
  return undefined;
}
