-- =====================================================================
-- devfeed - 003: takip edilenlerin akisi
-- schema.sql calistirildiktan sonra SQL Editor'de bir kez calistirin.
-- Tablolara dokunmaz, yalnizca yeni bir okuma fonksiyonu ekler.
--
-- get_feed ile ayni satiri dondurur, yalnizca takip ettiklerinizin gonderileri:
--   supabase.rpc('get_following_feed', { p_limit: 20, p_before: null })
-- =====================================================================
create or replace function public.get_following_feed(
  p_limit  int default 20,
  p_before timestamptz default null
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
  from public.follows f
  join public.posts p on p.author_id = f.following_id
  join public.profiles pr on pr.id = p.author_id
  where f.follower_id = auth.uid()
    and (p_before is null or p.created_at < p_before)
  order by p.created_at desc
  limit least(p_limit, 50);
$$;
