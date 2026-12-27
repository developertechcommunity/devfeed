import { writeErrorMessage } from "@/lib/safety";
import { supabase } from "@/lib/supabase";
import type { CommentWithAuthor } from "@/types/db";

// Yorum ya bir gönderinin ya bir blog yazısının altında
export type CommentTarget = { column: "post_id" | "blog_post_id"; id: string };

export const commentKeys = {
  all: ["comments"] as const,
  list: (targetId: string) => ["comments", targetId] as const,
};

export async function fetchComments({ column, id }: CommentTarget): Promise<CommentWithAuthor[]> {
  const { data, error } = await supabase
    .from("comments")
    .select("*, author:profiles!comments_author_id_fkey(username, display_name, avatar_url)")
    .eq(column, id)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function addComment({ column, id }: CommentTarget, userId: string, text: string) {
  const row = { author_id: userId, content: text.trim() };
  const { error } = await supabase
    .from("comments")
    .insert(column === "post_id" ? { ...row, post_id: id } : { ...row, blog_post_id: id });
  if (error) throw new Error(writeErrorMessage(error, "Yorum gönderilemedi. Tekrar dene."));
}
