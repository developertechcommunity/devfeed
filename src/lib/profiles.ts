import { supabase } from "@/lib/supabase";
import type { Profile, UserSummary } from "@/types/db";

// Sınırlar supabase/schema.sql ve 007 içindeki kontrollerle aynı
export const MAX_NAME = 60;
export const MAX_BIO = 300;
export const MAX_HEADLINE = 80;

export const profileKeys = {
  detail: (userId: string) => ["profile", userId] as const,
  follow: (userId: string) => ["follow", userId] as const,
  followList: (userId: string, kind: FollowKind) =>
    ["follow", userId, kind] as const,
  search: (query: string) => ["profile", "search", query] as const,
};

// Adresin tamamı yapıştırılırsa içinden kullanıcı adını alır
export function githubName(text: string): string {
  const pasted = /github\.com\/([^/?#\s]+)/i.exec(text)?.[1];
  return (pasted ?? text).trim().replace(/^@/, "");
}

export function linkedinName(text: string): string {
  const pasted = /linkedin\.com\/in\/([^/?#\s]+)/i.exec(text)?.[1];
  if (!pasted) return text.trim().replace(/^@/, "");
  try {
    // Türkçe harfli adresler %C3%BC gibi kodlanmış kopyalanıyor
    return decodeURIComponent(pasted);
  } catch {
    return pasted;
  }
}

export type FollowKind = "followers" | "following";
export type FollowListRow = UserSummary & { followed_at: string };

export type FollowInfo = {
  followers: number;
  following: number;
  followedByMe: boolean;
};

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchFollowInfo(
  userId: string,
  viewerId: string
): Promise<FollowInfo> {
  const [followers, following, mine] = await Promise.all([
    supabase
      .from("follows")
      .select("*", { count: "exact", head: true })
      .eq("following_id", userId),
    supabase
      .from("follows")
      .select("*", { count: "exact", head: true })
      .eq("follower_id", userId),
    supabase
      .from("follows")
      .select("following_id")
      .eq("follower_id", viewerId)
      .eq("following_id", userId)
      .maybeSingle(),
  ]);

  const error = followers.error ?? following.error ?? mine.error;
  if (error) throw error;

  return {
    followers: followers.count ?? 0,
    following: following.count ?? 0,
    followedByMe: Boolean(mine.data),
  };
}

export const FOLLOW_PAGE_SIZE = 30;

// En son takip edilen en üstte; imleç son satırın takip zamanı
export async function fetchFollowList(
  userId: string,
  kind: FollowKind,
  before: string | null
): Promise<FollowListRow[]> {
  const base = supabase.from("follows");
  let query =
    kind === "followers"
      ? base
          .select(
            "created_at, user:profiles!follows_follower_id_fkey(id, username, display_name, avatar_url)"
          )
          .eq("following_id", userId)
      : base
          .select(
            "created_at, user:profiles!follows_following_id_fkey(id, username, display_name, avatar_url)"
          )
          .eq("follower_id", userId);

  if (before) query = query.lt("created_at", before);

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(FOLLOW_PAGE_SIZE);
  if (error) throw error;
  return data.map((row) => ({ ...row.user, followed_at: row.created_at }));
}

export async function searchProfiles(query: string): Promise<UserSummary[]> {
  const { data, error } = await supabase.rpc("search_profiles", { p_query: query });
  if (error) throw error;
  return data ?? [];
}
