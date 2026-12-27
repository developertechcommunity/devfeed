import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { BlogDraft, BlogList, BlogRow } from "@/types/db";

// Sınırlar supabase/014_blog.sql ile aynı
export const BLOG_COVERS = "blog-covers";
export const MIN_BLOG_TITLE = 3;
export const MAX_BLOG_TITLE = 150;
export const MAX_BLOG_BODY = 50_000;
export const BLOG_PAGE_SIZE = 20;

// Aynı yazı girişsiz, üye ve organizatör için farklı bilgiyle geliyor; anahtarda o yüzden
// bakan kişi de var
export const blogKeys = {
  all: ["blog"] as const,
  lists: (viewer?: string) => ["blog", viewer ?? "ziyaretci", "list"] as const,
  list: (list: BlogList, viewer?: string) => [...blogKeys.lists(viewer), list] as const,
  post: (id: string, viewer?: string) => ["blog", viewer ?? "ziyaretci", "post", id] as const,
};

export async function fetchBlogPage(list: BlogList, before: string | null): Promise<BlogRow[]> {
  const { data, error } = await supabase.rpc("get_blog_posts", {
    p_list: list,
    p_limit: BLOG_PAGE_SIZE,
    p_before: before,
  });
  if (error) throw error;
  return data ?? [];
}

// Her liste başka bir zamana göre sıralı, imleç de o zaman
export function nextBlogCursor(list: BlogList, page: BlogRow[]): string | undefined {
  if (page.length < BLOG_PAGE_SIZE) return undefined;
  const last = page[page.length - 1];
  const time = { published: last.published_at, saved: last.saved_at, drafts: last.updated_at };
  return time[list] ?? undefined;
}

export async function fetchBlogPost(id: string): Promise<BlogRow | null> {
  const { data, error } = await supabase.rpc("get_blog_posts", { p_id: id });
  if (error) throw error;
  return data?.[0] ?? null;
}

// Metin arada değişmişse kaydetmek başkasının yazdığını silerdi
export class BlogConflictError extends Error {
  constructor() {
    super(
      "Bu yazı bu arada başka bir yerde değiştirildi. Metnini kopyala, yazıyı kapatıp yeniden aç."
    );
  }
}

export async function saveBlogPost(
  draft: BlogDraft,
  saved: { id: string; updatedAt: string } | null,
  isPublished: boolean
): Promise<{ id: string; updatedAt: string; oldCover: string | null }> {
  const { data, error } = await supabase.rpc("save_blog_post", {
    p_id: saved?.id ?? null,
    p_community_id: draft.communityId,
    p_title: draft.title,
    p_body: draft.body,
    p_cover: draft.cover,
    p_is_published: isPublished,
    p_known_at: saved?.updatedAt ?? null,
  });
  const row = data?.[0];
  if (error || !row) throw new Error("Yazı kaydedilemedi. Tekrar dene.");
  if (row.status === "conflict") throw new BlogConflictError();
  return { id: row.id, updatedAt: row.updated_at, oldCover: row.old_cover };
}

export async function deleteBlogPost(id: string) {
  const { data: cover, error } = await supabase.rpc("delete_blog_post", { p_id: id });
  if (error) throw error;
  if (cover) await removeCover(cover);
}

// Kapak silinemezse yazıya bağlı olmadığı için yalnızca organizatörlere açık kalır
export async function removeCover(path: string) {
  await supabase.storage.from(BLOG_COVERS).remove([path]);
}

async function setOwnRow(
  table: "blog_likes" | "blog_saves",
  blogPostId: string,
  userId: string,
  on: boolean
) {
  const row = { user_id: userId, blog_post_id: blogPostId };
  const { error } = on
    ? await supabase.from(table).insert(row)
    : await supabase.from(table).delete().eq("user_id", userId).eq("blog_post_id", blogPostId);
  // 23505: zaten eklenmiş, istenen durum bu
  if (error && error.code !== "23505") throw error;
}

export const likeBlogPost = (id: string, userId: string, on: boolean) =>
  setOwnRow("blog_likes", id, userId, on);
export const markBlogPostSaved = (id: string, userId: string, on: boolean) =>
  setOwnRow("blog_saves", id, userId, on);

type BlogCache = InfiniteData<BlogRow[], string | null> | BlogRow | null;

// Yazı önbellekte neredeyse orada değiştirir
export function patchBlogPost(
  queryClient: QueryClient,
  id: string,
  change: (row: BlogRow) => BlogRow
) {
  const patch = (row: BlogRow) => (row.id === id ? change(row) : row);
  queryClient.setQueriesData<BlogCache>({ queryKey: blogKeys.all }, (cache) => {
    if (!cache) return cache;
    if ("pages" in cache) return { ...cache, pages: cache.pages.map((rows) => rows.map(patch)) };
    return "id" in cache ? patch(cache) : cache;
  });
}
