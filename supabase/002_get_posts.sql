-- =====================================================================
-- devfeed - 002: tek gonderi ve kullanici gonderileri
-- schema.sql calistirildiktan sonra SQL Editor'de bir kez calistirin.
-- Tablolara dokunmaz, yalnizca yeni bir okuma fonksiyonu ekler.
--
-- get_feed ile ayni satiri dondurur, ama gonderi ya da yazara gore suzebilir:
--   Profil:        supabase.rpc('get_posts', { p_author_id: '...' })
--   Gonderi detay: supabase.rpc('get_posts', { p_post_id: '...' })
-- =====================================================================
create or replace function public.get_posts(
  p_author_id uuid default null,
  p_post_id   uuid default null,
  p_limit     int default 20,
  p_before    timestamptz default null
)
returns table (
  id            uuid,
  content       text,
  code_snippet  text,
  code_language text,
  created_at    timestamptz,
  author_id     uuid,
  username      text,
  display_name  text,
  avatar_url    text,
  like_count    bigint,
  comment_count bigint,
  liked_by_me   boolean
)
language sql
stable
as $$
  select
    p.id,
    p.content,
    p.code_snippet,
    p.code_language,
    p.created_at,
    pr.id as author_id,
    pr.username,
    pr.display_name,
    pr.avatar_url,
    (select count(*) from public.likes l where l.post_id = p.id)      as like_count,
    (select count(*) from public.comments c where c.post_id = p.id)   as comment_count,
    exists (
      select 1 from public.likes l
      where l.post_id = p.id and l.user_id = auth.uid()
    ) as liked_by_me
  from public.posts p
  join public.profiles pr on pr.id = p.author_id
  where (p_author_id is null or p.author_id = p_author_id)
    and (p_post_id is null or p.id = p_post_id)
    and (p_before is null or p.created_at < p_before)
  order by p.created_at desc
  limit least(p_limit, 50);
$$;
