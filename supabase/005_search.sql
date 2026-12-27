-- =====================================================================
-- devfeed - 005: kisi ve gonderi arama
-- schema.sql calistirildiktan sonra SQL Editor'de bir kez calistirin.
-- Tablolara dokunmaz, yalnizca okuma fonksiyonlari ekler.
-- =====================================================================

-- Aranan metindeki % ve _ joker sayilmasin, oldugu gibi aransin
create or replace function public.like_pattern(p_query text)
returns text
language sql
immutable
as $$
  select '%'
    || replace(replace(replace(p_query, '\', '\\'), '%', '\%'), '_', '\_')
    || '%';
$$;

-- supabase.rpc('search_profiles', { p_query: 'ada' })
-- Kullanici adi aranan metinle baslayanlar once gelir.
create or replace function public.search_profiles(
  p_query text,
  p_limit int default 30
)
returns table (
  id           uuid,
  username     text,
  display_name text,
  avatar_url   text
)
language sql
stable
as $$
  select pr.id, pr.username, pr.display_name, pr.avatar_url
  from public.profiles pr
  where pr.username ilike public.like_pattern(p_query)
     or pr.display_name ilike public.like_pattern(p_query)
  order by
    starts_with(lower(pr.username), lower(p_query)) desc,
    pr.username
  limit least(p_limit, 50);
$$;

-- supabase.rpc('search_posts', { p_query: 'react' })
-- get_feed ile ayni satiri dondurur; metinde, kodda ve dil adinda arar.
create or replace function public.search_posts(
  p_query  text,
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
  from public.posts p
  join public.profiles pr on pr.id = p.author_id
  where (
      p.content ilike public.like_pattern(p_query)
      or p.code_snippet ilike public.like_pattern(p_query)
      or p.code_language ilike public.like_pattern(p_query)
    )
    and (p_before is null or p.created_at < p_before)
  order by p.created_at desc
  limit least(p_limit, 50);
$$;
