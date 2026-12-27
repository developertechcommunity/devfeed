-- =====================================================================
-- devfeed - tek seferde kurulum
-- Yeni ve bos bir Supabase projesinde SQL Editor'e yapistirip bir kez calistirin.
--
-- Bu dosyayi elle degistirmeyin. schema.sql ile numarali dosyalarin birlesimidir;
-- degisikligi onlarda yapip "npm run kurulum-sql" ile yeniden uretin.
-- =====================================================================
do $$
begin
  if to_regclass('public.profiles') is not null then
    raise exception 'Tablolar zaten kurulu. Bu dosya yalnizca bos bir projede calisir.';
  end if;
end;
$$;

-- schema.sql
create table if not exists public.profiles (
  id              uuid primary key references auth.users on delete cascade,
  username        text unique not null check (char_length(username) between 3 and 30),
  display_name    text check (char_length(display_name) <= 60),
  bio             text check (char_length(bio) <= 300),
  avatar_url      text,
  github_username text,
  created_at      timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'username',
      split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 4)
    ),
    new.raw_user_meta_data ->> 'display_name'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table if not exists public.posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references public.profiles(id) on delete cascade,
  content       text not null check (char_length(content) between 1 and 2000),
  code_snippet  text check (char_length(code_snippet) <= 10000),
  code_language text,
  created_at    timestamptz not null default now()
);

create index if not exists posts_created_at_idx on public.posts (created_at desc);
create index if not exists posts_author_created_idx on public.posts (author_id, created_at desc);

create table if not exists public.follows (
  follower_id  uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint no_self_follow check (follower_id <> following_id)
);

create index if not exists follows_following_idx on public.follows (following_id);

create table if not exists public.likes (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  post_id    uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create index if not exists likes_post_idx on public.likes (post_id);

create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  content    text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists comments_post_created_idx on public.comments (post_id, created_at);

alter table public.profiles enable row level security;
alter table public.posts    enable row level security;
alter table public.follows  enable row level security;
alter table public.likes    enable row level security;
alter table public.comments enable row level security;

drop policy if exists "profiles okunabilir" on public.profiles;
create policy "profiles okunabilir" on public.profiles
  for select using (true);

drop policy if exists "kendi profilini guncelle" on public.profiles;
create policy "kendi profilini guncelle" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "postlar okunabilir" on public.posts;
create policy "postlar okunabilir" on public.posts
  for select using (true);

drop policy if exists "kendi postunu olustur" on public.posts;
create policy "kendi postunu olustur" on public.posts
  for insert with check (auth.uid() = author_id);

drop policy if exists "kendi postunu guncelle" on public.posts;
create policy "kendi postunu guncelle" on public.posts
  for update using (auth.uid() = author_id);

drop policy if exists "kendi postunu sil" on public.posts;
create policy "kendi postunu sil" on public.posts
  for delete using (auth.uid() = author_id);

drop policy if exists "takipler okunabilir" on public.follows;
create policy "takipler okunabilir" on public.follows
  for select using (true);

drop policy if exists "kendi adina takip et" on public.follows;
create policy "kendi adina takip et" on public.follows
  for insert with check (auth.uid() = follower_id);

drop policy if exists "kendi takibini birak" on public.follows;
create policy "kendi takibini birak" on public.follows
  for delete using (auth.uid() = follower_id);

drop policy if exists "begeniler okunabilir" on public.likes;
create policy "begeniler okunabilir" on public.likes
  for select using (true);

drop policy if exists "kendi adina begen" on public.likes;
create policy "kendi adina begen" on public.likes
  for insert with check (auth.uid() = user_id);

drop policy if exists "kendi begenini geri al" on public.likes;
create policy "kendi begenini geri al" on public.likes
  for delete using (auth.uid() = user_id);

drop policy if exists "yorumlar okunabilir" on public.comments;
create policy "yorumlar okunabilir" on public.comments
  for select using (true);

drop policy if exists "kendi adina yorum yap" on public.comments;
create policy "kendi adina yorum yap" on public.comments
  for insert with check (auth.uid() = author_id);

drop policy if exists "kendi yorumunu sil" on public.comments;
create policy "kendi yorumunu sil" on public.comments
  for delete using (auth.uid() = author_id);

create or replace function public.get_feed(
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
  where p_before is null or p.created_at < p_before
  order by p.created_at desc
  limit least(p_limit, 50);
$$;

-- 002_get_posts.sql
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

-- 003_get_following_feed.sql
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

-- 004_avatars.sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "kendi avatarini yukle" on storage.objects;
create policy "kendi avatarini yukle" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "kendi avatarini gor" on storage.objects;
create policy "kendi avatarini gor" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "kendi avatarini sil" on storage.objects;
create policy "kendi avatarini sil" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 005_search.sql
create or replace function public.like_pattern(p_query text)
returns text
language sql
immutable
as $$
  select '%'
    || replace(replace(replace(p_query, '\', '\\'), '%', '\%'), '_', '\_')
    || '%';
$$;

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

-- 006_communities_events.sql
create table if not exists public.communities (
  id          uuid primary key default gen_random_uuid(),
  slug        text unique not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  name        text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 500),
  is_visible  boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  role         text not null default 'member' check (role in ('member', 'organizer')),
  created_at   timestamptz not null default now(),
  primary key (community_id, user_id)
);

create table if not exists public.events (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  title        text not null check (char_length(title) between 3 and 120),
  description  text check (char_length(description) <= 4000),
  venue        text check (char_length(venue) <= 200),
  starts_at    timestamptz not null,
  created_at   timestamptz not null default now()
);

create index if not exists events_starts_at_idx on public.events (starts_at desc);

create table if not exists public.event_codes (
  event_id uuid primary key references public.events(id) on delete cascade,
  code     text not null check (char_length(code) between 6 and 40)
);

create table if not exists public.event_attendees (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_attendees_user_idx on public.event_attendees (user_id);

create table if not exists public.event_code_attempts (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists event_code_attempts_idx
  on public.event_code_attempts (user_id, created_at);

alter table public.posts
  add column if not exists event_id uuid references public.events(id) on delete cascade;

create index if not exists posts_event_created_idx
  on public.posts (event_id, created_at desc) where event_id is not null;

create or replace function public.is_organizer(p_community_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community_members m
    where m.community_id = p_community_id
      and m.user_id = auth.uid()
      and m.role = 'organizer'
  );
$$;

create or replace function public.can_manage_event(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id and public.is_organizer(e.community_id)
  );
$$;

create or replace function public.can_enter_event(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.event_attendees a
    where a.event_id = p_event_id and a.user_id = auth.uid()
  ) or public.can_manage_event(p_event_id);
$$;

alter table public.communities         enable row level security;
alter table public.community_members   enable row level security;
alter table public.events              enable row level security;
alter table public.event_codes         enable row level security;
alter table public.event_attendees     enable row level security;
alter table public.event_code_attempts enable row level security;

drop policy if exists "gorunur topluluklar okunabilir" on public.communities;
create policy "gorunur topluluklar okunabilir" on public.communities
  for select using (is_visible or public.is_organizer(id));

drop policy if exists "kendi uyeligini gor" on public.community_members;
create policy "kendi uyeligini gor" on public.community_members
  for select using (user_id = auth.uid() or public.is_organizer(community_id));

drop policy if exists "etkinlikler okunabilir" on public.events;
create policy "etkinlikler okunabilir" on public.events
  for select using (
    exists (select 1 from public.communities c where c.id = community_id)
  );

drop policy if exists "etkinlik ekle" on public.events;
create policy "etkinlik ekle" on public.events
  for insert with check (public.is_organizer(community_id));

drop policy if exists "etkinlik guncelle" on public.events;
create policy "etkinlik guncelle" on public.events
  for update using (public.is_organizer(community_id))
  with check (public.is_organizer(community_id));

drop policy if exists "etkinlik sil" on public.events;
create policy "etkinlik sil" on public.events
  for delete using (public.is_organizer(community_id));

drop policy if exists "kodu organizator yonetir" on public.event_codes;
create policy "kodu organizator yonetir" on public.event_codes
  for all using (public.can_manage_event(event_id))
  with check (public.can_manage_event(event_id));

drop policy if exists "katilimcilari katilanlar gorur" on public.event_attendees;
create policy "katilimcilari katilanlar gorur" on public.event_attendees
  for select using (public.can_enter_event(event_id));

drop policy if exists "etkinlikten ayril" on public.event_attendees;
create policy "etkinlikten ayril" on public.event_attendees
  for delete using (user_id = auth.uid() or public.can_manage_event(event_id));

drop policy if exists "postlar okunabilir" on public.posts;
create policy "postlar okunabilir" on public.posts
  for select using (event_id is null or public.can_enter_event(event_id));

drop policy if exists "kendi postunu olustur" on public.posts;
create policy "kendi postunu olustur" on public.posts
  for insert with check (
    auth.uid() = author_id
    and (event_id is null or public.can_enter_event(event_id))
  );

drop policy if exists "kendi postunu guncelle" on public.posts;
create policy "kendi postunu guncelle" on public.posts
  for update using (auth.uid() = author_id)
  with check (
    auth.uid() = author_id
    and (event_id is null or public.can_enter_event(event_id))
  );

drop policy if exists "begeniler okunabilir" on public.likes;
create policy "begeniler okunabilir" on public.likes
  for select using (exists (select 1 from public.posts p where p.id = post_id));

drop policy if exists "kendi adina begen" on public.likes;
create policy "kendi adina begen" on public.likes
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.posts p where p.id = post_id)
  );

drop policy if exists "yorumlar okunabilir" on public.comments;
create policy "yorumlar okunabilir" on public.comments
  for select using (exists (select 1 from public.posts p where p.id = post_id));

drop policy if exists "kendi adina yorum yap" on public.comments;
create policy "kendi adina yorum yap" on public.comments
  for insert with check (
    auth.uid() = author_id
    and exists (select 1 from public.posts p where p.id = post_id)
  );

create or replace function public.join_event(p_event_id uuid, p_code text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user      uuid := auth.uid();
  v_community uuid;
  v_code      text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  select e.community_id into v_community
  from public.events e
  join public.communities c on c.id = e.community_id
  where e.id = p_event_id and c.is_visible;

  if v_community is null then
    return 'not_found';
  end if;

  select ec.code into v_code from public.event_codes ec where ec.event_id = p_event_id;

  if v_code is not null then
    if (
      select count(*) from public.event_code_attempts t
      where t.user_id = v_user and t.created_at > now() - interval '15 minutes'
    ) >= 10 then
      return 'too_many';
    end if;

    if upper(trim(coalesce(p_code, ''))) <> upper(trim(v_code)) then
      insert into public.event_code_attempts (user_id) values (v_user);
      return 'wrong_code';
    end if;
  end if;

  insert into public.event_attendees (event_id, user_id)
  values (p_event_id, v_user)
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  values (v_community, v_user)
  on conflict do nothing;

  return 'joined';
end;
$$;

revoke execute on function public.join_event(uuid, text) from public, anon;
grant execute on function public.join_event(uuid, text) to authenticated;

create or replace function public.save_event(
  p_event_id     uuid,
  p_community_id uuid,
  p_title        text,
  p_description  text,
  p_venue        text,
  p_starts_at    timestamptz,
  p_code         text
)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_event_id is null then
    v_id := gen_random_uuid();
    insert into public.events (id, community_id, title, description, venue, starts_at)
    values (v_id, p_community_id, p_title, p_description, p_venue, p_starts_at);
  else
    update public.events
    set title = p_title, description = p_description,
        venue = p_venue, starts_at = p_starts_at
    where id = p_event_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Bu etkinligi duzenleme yetkin yok';
    end if;
  end if;

  if nullif(trim(p_code), '') is null then
    delete from public.event_codes where event_id = v_id;
  else
    insert into public.event_codes (event_id, code)
    values (v_id, trim(p_code))
    on conflict (event_id) do update set code = excluded.code;
  end if;

  return v_id;
end;
$$;

create or replace function public.event_attendee_count(p_event_id uuid)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select count(*) from public.event_attendees a where a.event_id = p_event_id;
$$;

create or replace function public.event_needs_code(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.event_codes c where c.event_id = p_event_id);
$$;

create or replace function public.get_events(p_event_id uuid default null)
returns table (
  id             uuid,
  community_id   uuid,
  community_name text,
  title          text,
  description    text,
  venue          text,
  starts_at      timestamptz,
  attendee_count bigint,
  needs_code     boolean,
  joined_by_me   boolean,
  can_manage     boolean
)
language sql stable
as $$
  select
    e.id,
    e.community_id,
    c.name,
    e.title,
    e.description,
    e.venue,
    e.starts_at,
    public.event_attendee_count(e.id),
    public.event_needs_code(e.id),
    exists (
      select 1 from public.event_attendees a
      where a.event_id = e.id and a.user_id = auth.uid()
    ),
    public.is_organizer(e.community_id)
  from public.events e
  join public.communities c on c.id = e.community_id
  where p_event_id is null or e.id = p_event_id
  order by e.starts_at desc
  limit 200;
$$;

drop function if exists public.get_feed(int, timestamptz);
drop function if exists public.get_following_feed(int, timestamptz);
drop function if exists public.get_posts(uuid, uuid, int, timestamptz);
drop function if exists public.search_posts(text, int, timestamptz);
drop function if exists public.get_event_posts(uuid, int, timestamptz);
drop view if exists public.post_rows;

create view public.post_rows with (security_invoker = true) as
select
  p.id,
  p.content,
  p.code_snippet,
  p.code_language,
  p.created_at,
  p.author_id,
  pr.username,
  pr.display_name,
  pr.avatar_url,
  (select count(*) from public.likes l where l.post_id = p.id)    as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.likes l
    where l.post_id = p.id and l.user_id = auth.uid()
  ) as liked_by_me,
  p.event_id,
  e.title as event_title
from public.posts p
join public.profiles pr on pr.id = p.author_id
left join public.events e on e.id = p.event_id;

create function public.get_feed(p_limit int default 20, p_before timestamptz default null)
returns setof public.post_rows
language sql stable
as $$
  select * from public.post_rows r
  where r.event_id is null
    and (p_before is null or r.created_at < p_before)
  order by r.created_at desc
  limit least(p_limit, 50);
$$;

create function public.get_following_feed(p_limit int default 20, p_before timestamptz default null)
returns setof public.post_rows
language sql stable
as $$
  select r.* from public.post_rows r
  where r.event_id is null
    and exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid() and f.following_id = r.author_id
    )
    and (p_before is null or r.created_at < p_before)
  order by r.created_at desc
  limit least(p_limit, 50);
$$;

create function public.get_posts(
  p_author_id uuid default null,
  p_post_id   uuid default null,
  p_limit     int default 20,
  p_before    timestamptz default null
)
returns setof public.post_rows
language sql stable
as $$
  select * from public.post_rows r
  where (p_author_id is null or r.author_id = p_author_id)
    and (p_post_id is null or r.id = p_post_id)
    and (p_before is null or r.created_at < p_before)
  order by r.created_at desc
  limit least(p_limit, 50);
$$;

create function public.search_posts(
  p_query  text,
  p_limit  int default 20,
  p_before timestamptz default null
)
returns setof public.post_rows
language sql stable
as $$
  select * from public.post_rows r
  where (
      r.content ilike public.like_pattern(p_query)
      or r.code_snippet ilike public.like_pattern(p_query)
      or r.code_language ilike public.like_pattern(p_query)
    )
    and (p_before is null or r.created_at < p_before)
  order by r.created_at desc
  limit least(p_limit, 50);
$$;

create function public.get_event_posts(
  p_event_id uuid,
  p_limit    int default 20,
  p_before   timestamptz default null
)
returns setof public.post_rows
language sql stable
as $$
  select * from public.post_rows r
  where r.event_id = p_event_id
    and (p_before is null or r.created_at < p_before)
  order by r.created_at desc
  limit least(p_limit, 50);
$$;

insert into public.communities (slug, name, description, is_visible)
values ('dtc', 'Developer Tech Community', 'Where Technology Meets Network', true)
on conflict (slug) do nothing;

-- 007_notifications_announcements.sql
alter table public.profiles
  add column if not exists headline text
    check (char_length(headline) <= 80),
  add column if not exists linkedin_username text
    check (linkedin_username ~ '^[^/?#[:space:]]{3,100}$');

alter table public.posts
  add column if not exists is_announcement boolean not null default false,
  add column if not exists edited_at timestamptz;

alter table public.posts drop constraint if exists duyuru_etkinlikte_olur;
alter table public.posts add constraint duyuru_etkinlikte_olur
  check (not is_announcement or event_id is not null);

create index if not exists posts_announcements_idx
  on public.posts (event_id, created_at desc) where is_announcement;

create or replace function public.stamp_post_edit()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.edited_at := null;
  elsif (new.content, new.code_snippet, new.code_language)
        is distinct from (old.content, old.code_snippet, old.code_language) then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_post_edit on public.posts;
create trigger stamp_post_edit
  before insert or update on public.posts
  for each row execute function public.stamp_post_edit();

drop policy if exists "kendi postunu olustur" on public.posts;
create policy "kendi postunu olustur" on public.posts
  for insert with check (
    auth.uid() = author_id
    and (event_id is null or public.can_enter_event(event_id))
    and (not is_announcement or public.can_manage_event(event_id))
  );

drop policy if exists "kendi postunu guncelle" on public.posts;
create policy "kendi postunu guncelle" on public.posts
  for update using (auth.uid() = author_id)
  with check (
    auth.uid() = author_id
    and (event_id is null or public.can_enter_event(event_id))
    and (not is_announcement or public.can_manage_event(event_id))
  );

create or replace function public.set_announcement(p_post_id uuid, p_on boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.posts p
  set is_announcement = p_on
  where p.id = p_post_id
    and public.can_manage_event(p.event_id)
    and (not p_on or p.author_id = auth.uid());

  if not found then
    raise exception 'Bu gonderiyi duyuru yapma yetkin yok';
  end if;
end;
$$;

create or replace view public.post_rows with (security_invoker = true) as
select
  p.id,
  p.content,
  p.code_snippet,
  p.code_language,
  p.created_at,
  p.author_id,
  pr.username,
  pr.display_name,
  pr.avatar_url,
  (select count(*) from public.likes l where l.post_id = p.id)    as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.likes l
    where l.post_id = p.id and l.user_id = auth.uid()
  ) as liked_by_me,
  p.event_id,
  e.title as event_title,
  p.is_announcement,
  p.edited_at
from public.posts p
join public.profiles pr on pr.id = p.author_id
left join public.events e on e.id = p.event_id;

create or replace function public.get_event_posts(
  p_event_id uuid,
  p_limit    int default 20,
  p_before   timestamptz default null
)
returns setof public.post_rows
language sql stable
as $$
  select * from public.post_rows r
  where r.event_id = p_event_id
    and not r.is_announcement
    and (p_before is null or r.created_at < p_before)
  order by r.created_at desc
  limit least(p_limit, 50);
$$;

create or replace function public.get_event_announcements(p_event_id uuid)
returns setof public.post_rows
language sql stable
as $$
  select * from public.post_rows r
  where r.event_id = p_event_id and r.is_announcement
  order by r.created_at desc
  limit 50;
$$;

create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  actor_id   uuid not null references public.profiles(id) on delete cascade,
  kind       text not null
    check (kind in ('comment', 'like', 'follow', 'event_post', 'announcement')),
  post_id    uuid references public.posts(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  event_id   uuid references public.events(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_post_idx on public.notifications (post_id);
create index if not exists notifications_comment_idx on public.notifications (comment_id);

create unique index if not exists notifications_like_idx
  on public.notifications (user_id, actor_id, post_id) where kind = 'like';
create unique index if not exists notifications_follow_idx
  on public.notifications (user_id, actor_id) where kind = 'follow';
create unique index if not exists notifications_event_post_idx
  on public.notifications (user_id, event_id) where kind = 'event_post';
create unique index if not exists notifications_announcement_idx
  on public.notifications (user_id, post_id) where kind = 'announcement';

create or replace function public.notify_comment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notifications (user_id, actor_id, kind, post_id, comment_id)
  select p.author_id, new.author_id, 'comment', p.id, new.id
  from public.posts p
  where p.id = new.post_id and p.author_id <> new.author_id;
  return null;
end;
$$;

create or replace function public.notify_like()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications n
    where n.kind = 'like' and n.actor_id = old.user_id and n.post_id = old.post_id;
  else
    insert into public.notifications (user_id, actor_id, kind, post_id)
    select p.author_id, new.user_id, 'like', p.id
    from public.posts p
    where p.id = new.post_id and p.author_id <> new.user_id
    on conflict do nothing;
  end if;
  return null;
end;
$$;

create or replace function public.notify_follow()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications n
    where n.kind = 'follow'
      and n.actor_id = old.follower_id and n.user_id = old.following_id;
  else
    insert into public.notifications (user_id, actor_id, kind)
    values (new.following_id, new.follower_id, 'follow')
    on conflict do nothing;
  end if;
  return null;
end;
$$;

create or replace function public.notify_event_post()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.event_id is null then
    return null;
  end if;

  if new.is_announcement then
    insert into public.notifications (user_id, actor_id, kind, post_id, event_id)
    select r.user_id, new.author_id, 'announcement', new.id, new.event_id
    from public.event_people(new.event_id) r
    where r.user_id <> new.author_id
    on conflict do nothing;
  elsif tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind, event_id)
    select r.user_id, new.author_id, 'event_post', new.event_id
    from public.event_people(new.event_id) r
    where r.user_id <> new.author_id
    on conflict (user_id, event_id) where kind = 'event_post'
    do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;
  end if;
  return null;
end;
$$;

create or replace function public.event_people(p_event_id uuid)
returns table (user_id uuid)
language sql stable security definer set search_path = ''
as $$
  select a.user_id from public.event_attendees a where a.event_id = p_event_id
  union
  select m.user_id
  from public.community_members m
  join public.events e on e.community_id = m.community_id
  where e.id = p_event_id and m.role = 'organizer';
$$;

drop trigger if exists notify_comment on public.comments;
create trigger notify_comment after insert on public.comments
  for each row execute function public.notify_comment();

drop trigger if exists notify_like on public.likes;
create trigger notify_like after insert or delete on public.likes
  for each row execute function public.notify_like();

drop trigger if exists notify_follow on public.follows;
create trigger notify_follow after insert or delete on public.follows
  for each row execute function public.notify_follow();

drop trigger if exists notify_event_post on public.posts;
create trigger notify_event_post after insert or update of is_announcement on public.posts
  for each row execute function public.notify_event_post();

alter table public.notifications enable row level security;

drop policy if exists "kendi bildirimlerini gor" on public.notifications;
create policy "kendi bildirimlerini gor" on public.notifications
  for select using (user_id = auth.uid());

create or replace view public.notification_rows with (security_invoker = true) as
select
  n.id,
  n.kind,
  n.created_at,
  n.read_at is not null as is_read,
  n.actor_id,
  a.username,
  a.display_name,
  a.avatar_url,
  n.post_id,
  n.event_id,
  e.title as event_title,
  left(coalesce(c.content, p.content), 140) as excerpt
from public.notifications n
join public.profiles a on a.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.events e on e.id = n.event_id
where case n.kind
  when 'follow'     then true
  when 'event_post' then public.can_enter_event(n.event_id)
  else p.id is not null
end;

create or replace function public.mark_notifications_read(p_until timestamptz)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications
  set read_at = now()
  where user_id = auth.uid() and read_at is null and created_at <= p_until;
$$;

revoke all on
  public.profiles, public.posts, public.follows, public.likes, public.comments,
  public.communities, public.community_members, public.events, public.event_codes,
  public.event_attendees, public.event_code_attempts, public.notifications,
  public.post_rows, public.notification_rows
from anon, authenticated;

grant select, update                 on public.profiles          to authenticated;
grant select, insert, update, delete on public.posts             to authenticated;
grant select, insert, delete         on public.follows           to authenticated;
grant select, insert, delete         on public.likes             to authenticated;
grant select, insert, delete         on public.comments          to authenticated;
grant select                         on public.communities       to authenticated;
grant select                         on public.community_members to authenticated;
grant select, insert, update, delete on public.events            to authenticated;
grant select, insert, update, delete on public.event_codes       to authenticated;
grant select, delete                 on public.event_attendees   to authenticated;
grant select                         on public.notifications     to authenticated;
grant select                         on public.post_rows         to authenticated;
grant select                         on public.notification_rows to authenticated;

grant select (id, username) on public.profiles to anon;

do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select p.oid::regprocedure
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'get_feed', 'get_following_feed', 'get_posts', 'search_posts', 'search_profiles',
        'like_pattern', 'get_events', 'get_event_posts', 'get_event_announcements',
        'join_event', 'save_event', 'set_announcement', 'mark_notifications_read',
        'is_organizer', 'can_manage_event', 'can_enter_event',
        'event_attendee_count', 'event_needs_code'
      )
  loop
    execute format('revoke execute on function %s from public, anon', v_function);
    execute format('grant execute on function %s to authenticated', v_function);
  end loop;
end;
$$;

revoke execute on function public.event_people(uuid) from public, anon, authenticated;

-- 008_safety_account.sql
create schema if not exists private;

alter table public.communities
  add column if not exists moderates_general boolean not null default false;

update public.communities set moderates_general = true where slug = 'dtc';

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint kendini_engelleyemez check (blocker_id <> blocked_id)
);

create index if not exists blocks_blocked_idx on public.blocks (blocked_id);

create table if not exists public.suspensions (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid references public.profiles(id) on delete set null,
  target_kind      text not null check (target_kind in ('post', 'comment', 'user')),
  target_id        uuid not null,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  event_id         uuid references public.events(id) on delete cascade,
  post_id          uuid references public.posts(id) on delete set null,
  reason           text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  note             text check (char_length(note) <= 500),
  snapshot         text,
  created_at       timestamptz not null default now(),
  resolved_at      timestamptz,
  resolved_by      uuid references public.profiles(id) on delete set null,
  resolution       text check (resolution in ('dismiss', 'remove', 'suspend'))
);

create unique index if not exists reports_open_once_idx
  on public.reports (reporter_id, target_kind, target_id) where resolved_at is null;
create index if not exists reports_open_target_idx
  on public.reports (target_kind, target_id) where resolved_at is null;

create or replace function private.hidden_user_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select b.blocked_id from public.blocks b where b.blocker_id = auth.uid()
  union
  select b.blocker_id from public.blocks b where b.blocked_id = auth.uid();
$$;

create or replace function private.is_suspended()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.suspensions s where s.user_id = auth.uid());
$$;

create or replace function private.moderates_general()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.community_members m
    join public.communities c on c.id = m.community_id
    where m.user_id = auth.uid() and m.role = 'organizer' and c.moderates_general
  );
$$;

create or replace function private.can_moderate(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_event_id is null then private.moderates_general()
    else public.can_manage_event(p_event_id)
  end;
$$;

create or replace function private.is_any_organizer(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community_members m
    where m.user_id = p_user_id and m.role = 'organizer'
  );
$$;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.hidden_user_ids()   to authenticated;
grant execute on function private.is_suspended()      to authenticated;
grant execute on function private.moderates_general() to authenticated;

alter table public.blocks enable row level security;

drop policy if exists "kendi engellerini gor" on public.blocks;
create policy "kendi engellerini gor" on public.blocks
  for select using (blocker_id = auth.uid());

drop policy if exists "kendi adina engelle" on public.blocks;
create policy "kendi adina engelle" on public.blocks
  for insert with check (blocker_id = auth.uid());

drop policy if exists "kendi engelini kaldir" on public.blocks;
create policy "kendi engelini kaldir" on public.blocks
  for delete using (blocker_id = auth.uid());

drop policy if exists "profiles okunabilir" on public.profiles;
create policy "profiles okunabilir" on public.profiles
  for select to authenticated
  using (id <> all (array(select private.hidden_user_ids())));

drop policy if exists "kullanici adi alinmis mi" on public.profiles;
create policy "kullanici adi alinmis mi" on public.profiles
  for select to anon using (true);

drop policy if exists "postlar okunabilir" on public.posts;
create policy "postlar okunabilir" on public.posts
  for select using (
    (event_id is null or public.can_enter_event(event_id))
    and author_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "yorumlar okunabilir" on public.comments;
create policy "yorumlar okunabilir" on public.comments
  for select using (
    exists (select 1 from public.posts p where p.id = post_id)
    and author_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "begeniler okunabilir" on public.likes;
create policy "begeniler okunabilir" on public.likes
  for select using (
    exists (select 1 from public.posts p where p.id = post_id)
    and user_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "takipler okunabilir" on public.follows;
create policy "takipler okunabilir" on public.follows
  for select using (
    follower_id <> all (array(select private.hidden_user_ids()))
    and following_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "katilimcilari katilanlar gorur" on public.event_attendees;
create policy "katilimcilari katilanlar gorur" on public.event_attendees
  for select using (
    public.can_enter_event(event_id)
    and user_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "kendi profilini guncelle" on public.profiles;
create policy "kendi profilini guncelle" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and not private.is_suspended());

drop policy if exists "kendi postunu olustur" on public.posts;
create policy "kendi postunu olustur" on public.posts
  for insert with check (
    auth.uid() = author_id
    and not private.is_suspended()
    and (event_id is null or public.can_enter_event(event_id))
    and (not is_announcement or public.can_manage_event(event_id))
  );

drop policy if exists "kendi postunu guncelle" on public.posts;
create policy "kendi postunu guncelle" on public.posts
  for update using (auth.uid() = author_id)
  with check (
    auth.uid() = author_id
    and not private.is_suspended()
    and (event_id is null or public.can_enter_event(event_id))
    and (not is_announcement or public.can_manage_event(event_id))
  );

drop policy if exists "kendi adina begen" on public.likes;
create policy "kendi adina begen" on public.likes
  for insert with check (
    auth.uid() = user_id
    and not private.is_suspended()
    and exists (select 1 from public.posts p where p.id = post_id)
  );

drop policy if exists "kendi adina yorum yap" on public.comments;
create policy "kendi adina yorum yap" on public.comments
  for insert with check (
    auth.uid() = author_id
    and not private.is_suspended()
    and exists (select 1 from public.posts p where p.id = post_id)
  );

drop policy if exists "kendi adina takip et" on public.follows;
create policy "kendi adina takip et" on public.follows
  for insert with check (
    auth.uid() = follower_id
    and not private.is_suspended()
    and following_id <> all (array(select private.hidden_user_ids()))
  );

create or replace function public.clean_after_block()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.follows f
  where (f.follower_id = new.blocker_id and f.following_id = new.blocked_id)
     or (f.follower_id = new.blocked_id and f.following_id = new.blocker_id);

  delete from public.notifications n
  where n.kind <> 'report'
    and ((n.user_id = new.blocker_id and n.actor_id = new.blocked_id)
      or (n.user_id = new.blocked_id and n.actor_id = new.blocker_id));
  return null;
end;
$$;

drop trigger if exists clean_after_block on public.blocks;
create trigger clean_after_block after insert on public.blocks
  for each row execute function public.clean_after_block();

create or replace function public.get_blocked_users()
returns table (id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.avatar_url
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc;
$$;

create or replace function public.notify_event_post()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.event_id is null then
    return null;
  end if;

  if new.is_announcement then
    insert into public.notifications (user_id, actor_id, kind, post_id, event_id)
    select r.user_id, new.author_id, 'announcement', new.id, new.event_id
    from public.event_people(new.event_id) r
    where r.user_id <> new.author_id
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = r.user_id and b.blocked_id = new.author_id)
           or (b.blocker_id = new.author_id and b.blocked_id = r.user_id)
      )
    on conflict do nothing;
  elsif tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind, event_id)
    select r.user_id, new.author_id, 'event_post', new.event_id
    from public.event_people(new.event_id) r
    where r.user_id <> new.author_id
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = r.user_id and b.blocked_id = new.author_id)
           or (b.blocker_id = new.author_id and b.blocked_id = r.user_id)
      )
    on conflict (user_id, event_id) where kind = 'event_post'
    do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;
  end if;
  return null;
end;
$$;

alter table public.suspensions enable row level security;

drop policy if exists "yazma yasagini gor" on public.suspensions;
create policy "yazma yasagini gor" on public.suspensions
  for select using (user_id = auth.uid() or private.moderates_general());

drop policy if exists "yazma yasagini kaldir" on public.suspensions;
create policy "yazma yasagini kaldir" on public.suspensions
  for delete using (private.moderates_general() and user_id <> auth.uid());

alter table public.reports enable row level security;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('comment', 'like', 'follow', 'event_post', 'announcement', 'report'));

create unique index if not exists notifications_report_idx
  on public.notifications (user_id, actor_id) where kind = 'report';

create or replace function public.report_content(
  p_kind      text,
  p_target_id uuid,
  p_reason    text,
  p_note      text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_author uuid;
  v_event  uuid;
  v_post   uuid;
  v_text   text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  if p_kind = 'post' then
    select p.author_id, p.event_id, p.id, concat_ws(E'\n', p.content, p.code_snippet)
    into v_author, v_event, v_post, v_text
    from public.posts p where p.id = p_target_id;
  elsif p_kind = 'comment' then
    select c.author_id, p.event_id, p.id, c.content
    into v_author, v_event, v_post, v_text
    from public.comments c join public.posts p on p.id = c.post_id
    where c.id = p_target_id;
  elsif p_kind = 'user' then
    select p.id, concat_ws(E'\n', p.display_name, p.headline, p.bio)
    into v_author, v_text
    from public.profiles p where p.id = p_target_id;
  end if;

  if v_author is null or (v_event is not null and not public.can_enter_event(v_event)) then
    raise exception 'Icerik bulunamadi';
  end if;
  if v_author = v_user then
    raise exception 'Kendini sikayet edemezsin';
  end if;
  if (
    select count(*) from public.reports r
    where r.reporter_id = v_user and r.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'Bugunluk sikayet siniri doldu';
  end if;

  insert into public.reports
    (reporter_id, target_kind, target_id, reported_user_id, event_id, post_id, reason, note, snapshot)
  values
    (v_user, p_kind, p_target_id, v_author, v_event, v_post, p_reason,
     nullif(trim(p_note), ''), left(v_text, 1000))
  on conflict do nothing;

  if found then
    insert into public.notifications (user_id, actor_id, kind)
    select distinct m.user_id, v_author, 'report'
    from public.community_members m
    join public.communities c on c.id = m.community_id
    where m.role = 'organizer'
      and m.user_id not in (v_author, v_user)
      and case
        when v_event is null then c.moderates_general
        else c.id = (select e.community_id from public.events e where e.id = v_event)
      end
    on conflict (user_id, actor_id) where kind = 'report'
    do update set created_at = now(), read_at = null;
  end if;
end;
$$;

create or replace function public.get_open_reports()
returns table (
  target_kind    text,
  target_id      uuid,
  post_id        uuid,
  user_id        uuid,
  username       text,
  display_name   text,
  avatar_url     text,
  event_title    text,
  report_count   bigint,
  reasons        text[],
  notes          text[],
  snapshot       text,
  last_report_at timestamptz,
  can_suspend    boolean
)
language sql stable security definer set search_path = ''
as $$
  select
    r.target_kind,
    r.target_id,
    max(r.post_id::text)::uuid,
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    max(e.title),
    count(*),
    array_agg(distinct r.reason),
    coalesce(array_agg(r.note) filter (where r.note is not null), '{}'),
    max(r.snapshot),
    max(r.created_at),
    private.moderates_general() and not private.is_any_organizer(p.id)
  from public.reports r
  join public.profiles p on p.id = r.reported_user_id
  left join public.events e on e.id = r.event_id
  where r.resolved_at is null
    and r.reported_user_id <> auth.uid()
    and private.can_moderate(r.event_id)
  group by r.target_kind, r.target_id, p.id
  order by max(r.created_at) desc
  limit 100;
$$;

create or replace function public.open_report_count()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select case when private.is_any_organizer(auth.uid()) then (
    select count(distinct (r.target_kind, r.target_id))
    from public.reports r
    where r.resolved_at is null
      and r.reported_user_id <> auth.uid()
      and private.can_moderate(r.event_id)
  ) end;
$$;

create or replace function public.resolve_report(p_kind text, p_target_id uuid, p_action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reported uuid;
begin
  select r.reported_user_id into v_reported
  from public.reports r
  where r.target_kind = p_kind and r.target_id = p_target_id
    and r.resolved_at is null
    and r.reported_user_id <> auth.uid()
    and private.can_moderate(r.event_id)
  limit 1;

  if v_reported is null then
    raise exception 'Bu sikayet kapanmis ya da yetkin yok';
  end if;
  if p_action not in ('dismiss', 'remove', 'suspend') or (p_action = 'remove' and p_kind = 'user') then
    raise exception 'Gecersiz islem';
  end if;

  if p_action = 'suspend' then
    if not private.moderates_general() or private.is_any_organizer(v_reported) then
      raise exception 'Bu kisinin yazmasini durduramazsin';
    end if;
    insert into public.suspensions (user_id, created_by)
    values (v_reported, auth.uid())
    on conflict do nothing;
  end if;

  if p_action <> 'dismiss' then
    if p_kind = 'post' then
      delete from public.posts p where p.id = p_target_id;
    elsif p_kind = 'comment' then
      delete from public.comments c where c.id = p_target_id;
    end if;
  end if;

  update public.reports r
  set resolved_at = now(), resolved_by = auth.uid(), resolution = p_action, snapshot = null
  where r.target_kind = p_kind and r.target_id = p_target_id and r.resolved_at is null;
end;
$$;

create or replace view public.notification_rows with (security_invoker = true) as
select
  n.id,
  n.kind,
  n.created_at,
  n.read_at is not null as is_read,
  n.actor_id,
  a.username,
  a.display_name,
  a.avatar_url,
  n.post_id,
  n.event_id,
  e.title as event_title,
  left(coalesce(c.content, p.content), 140) as excerpt
from public.notifications n
join public.profiles a on a.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.events e on e.id = n.event_id
where case
  when n.kind in ('follow', 'report') then true
  when n.kind = 'event_post'          then public.can_enter_event(n.event_id)
  when n.kind = 'comment'             then p.id is not null and c.id is not null
  else p.id is not null
end;

create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Oturum gerekli';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on public.blocks, public.suspensions, public.reports from anon, authenticated;
grant select, insert, delete on public.blocks      to authenticated;
grant select, delete         on public.suspensions to authenticated;

revoke execute on function
  public.get_blocked_users(), public.report_content(text, uuid, text, text),
  public.get_open_reports(), public.open_report_count(),
  public.resolve_report(text, uuid, text), public.delete_my_account()
from public, anon;
grant execute on function
  public.get_blocked_users(), public.report_content(text, uuid, text, text),
  public.get_open_reports(), public.open_report_count(),
  public.resolve_report(text, uuid, text), public.delete_my_account()
to authenticated;

-- 009_release_hardening.sql
update public.profiles
set username = left(regexp_replace(username, '[^A-Za-z0-9_]', '_', 'g'), 21)
               || '_' || left(id::text, 8)
where username !~ '^[A-Za-z0-9_]{3,30}$';

update public.profiles p
set username = left(p.username, 21) || '_' || left(p.id::text, 8)
where exists (
  select 1 from public.profiles older
  where lower(older.username) = lower(p.username)
    and (older.created_at, older.id) < (p.created_at, p.id)
);

alter table public.profiles drop constraint if exists kullanici_adi_bicimi;
alter table public.profiles add constraint kullanici_adi_bicimi
  check (username ~ '^[A-Za-z0-9_]{3,30}$');

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

create or replace function public.username_taken(p_username text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where lower(p.username) = lower(p_username)
  );
$$;

revoke execute on function public.username_taken(text) from public;
grant execute on function public.username_taken(text) to anon, authenticated;

drop policy if exists "kullanici adi alinmis mi" on public.profiles;
revoke all on public.profiles from anon;
revoke select (id, username) on public.profiles from anon;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'username', 'uye_' || left(new.id::text, 8)),
    new.raw_user_meta_data ->> 'display_name'
  );
  return new;
end;
$$;

revoke insert, update on
  public.profiles, public.posts, public.comments, public.likes, public.follows,
  public.blocks, public.events, public.event_codes
from authenticated;

grant update (display_name, bio, headline, avatar_url, github_username, linkedin_username)
  on public.profiles to authenticated;

grant insert (author_id, content, code_snippet, code_language, event_id, is_announcement)
  on public.posts to authenticated;
grant update (content, code_snippet, code_language) on public.posts to authenticated;

grant insert (post_id, author_id, content)   on public.comments to authenticated;
grant insert (user_id, post_id)              on public.likes    to authenticated;
grant insert (follower_id, following_id)     on public.follows  to authenticated;
grant insert (blocker_id, blocked_id)        on public.blocks   to authenticated;

grant insert (id, community_id, title, description, venue, starts_at)
  on public.events to authenticated;
grant update (title, description, venue, starts_at) on public.events to authenticated;
grant insert (event_id, code), update (code) on public.event_codes to authenticated;

create or replace function public.join_event(p_event_id uuid, p_code text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user      uuid := auth.uid();
  v_community uuid;
  v_code      text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  select e.community_id into v_community
  from public.events e
  join public.communities c on c.id = e.community_id
  where e.id = p_event_id and c.is_visible;

  if v_community is null then
    return 'not_found';
  end if;

  select ec.code into v_code from public.event_codes ec where ec.event_id = p_event_id;

  if v_code is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('join_event:' || v_user::text, 0)
    );
    delete from public.event_code_attempts t
    where t.user_id = v_user and t.created_at < now() - interval '1 day';

    if (
      select count(*) from public.event_code_attempts t
      where t.user_id = v_user and t.created_at > now() - interval '15 minutes'
    ) >= 10 then
      return 'too_many';
    end if;

    if upper(trim(coalesce(p_code, ''))) <> upper(trim(v_code)) then
      insert into public.event_code_attempts (user_id) values (v_user);
      return 'wrong_code';
    end if;
  end if;

  insert into public.event_attendees (event_id, user_id)
  values (p_event_id, v_user)
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  values (v_community, v_user)
  on conflict do nothing;

  return 'joined';
end;
$$;

drop policy if exists "kendi avatarini yukle" on storage.objects;
create policy "kendi avatarini yukle" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (
      select count(*) from storage.objects mine
      where mine.bucket_id = 'avatars'
        and (storage.foldername(mine.name))[1] = auth.uid()::text
    ) < 10
  );

create or replace function private.clear_closed_report()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.note := null;
  new.snapshot := null;
  return new;
end;
$$;

revoke execute on function private.clear_closed_report() from public;

drop trigger if exists clear_closed_report on public.reports;
create trigger clear_closed_report before update on public.reports
  for each row when (new.resolved_at is not null)
  execute function private.clear_closed_report();

update public.reports set note = null
where resolved_at is not null and note is not null;

-- 010_photos_skills.sql
create or replace function public.valid_skills(p_skills text[])
returns boolean
language sql immutable set search_path = ''
as $$
  select cardinality(p_skills) <= 10
    and coalesce(bool_and(
      s is not null and s = trim(s) and char_length(s) between 1 and 30
    ), true)
    and count(distinct lower(s)) = count(*)
  from unnest(p_skills) s;
$$;

alter table public.profiles
  add column if not exists skills text[] not null default '{}';
alter table public.profiles drop constraint if exists teknolojiler_gecerli;
alter table public.profiles add constraint teknolojiler_gecerli
  check (public.valid_skills(skills));

grant update (skills) on public.profiles to authenticated;

drop function if exists public.search_profiles(text, int);
create function public.search_profiles(p_query text, p_limit int default 30)
returns table (
  id           uuid,
  username     text,
  display_name text,
  avatar_url   text,
  headline     text,
  skills       text[]
)
language sql stable
as $$
  select pr.id, pr.username, pr.display_name, pr.avatar_url, pr.headline, pr.skills
  from public.profiles pr
  where pr.username ilike public.like_pattern(p_query)
     or pr.display_name ilike public.like_pattern(p_query)
     or pr.headline ilike public.like_pattern(p_query)
     or array_to_string(pr.skills, ' ') ilike public.like_pattern(p_query)
  order by
    starts_with(lower(pr.username), lower(p_query)) desc,
    pr.username
  limit least(p_limit, 50);
$$;

create or replace function public.get_event_attendees(
  p_event_id uuid,
  p_query    text default null,
  p_skill    text default null,
  p_limit    int default 30,
  p_after    timestamptz default null
)
returns table (
  id           uuid,
  username     text,
  display_name text,
  avatar_url   text,
  headline     text,
  skills       text[],
  joined_at    timestamptz
)
language sql stable
as $$
  select pr.id, pr.username, pr.display_name, pr.avatar_url, pr.headline, pr.skills, a.created_at
  from public.event_attendees a
  join public.profiles pr on pr.id = a.user_id
  where a.event_id = p_event_id
    and (p_after is null or a.created_at > p_after)
    and (p_skill is null or exists (
      select 1 from unnest(pr.skills) s where lower(s) = lower(p_skill)
    ))
    and (
      coalesce(p_query, '') = ''
      or pr.username ilike public.like_pattern(p_query)
      or pr.display_name ilike public.like_pattern(p_query)
      or pr.headline ilike public.like_pattern(p_query)
      or array_to_string(pr.skills, ' ') ilike public.like_pattern(p_query)
    )
  order by a.created_at
  limit least(p_limit, 50);
$$;

create or replace function public.get_event_skills(p_event_id uuid)
returns table (skill text, people bigint)
language sql stable
as $$
  select mode() within group (order by s), count(distinct pr.id)
  from public.event_attendees a
  join public.profiles pr on pr.id = a.user_id
  cross join lateral unnest(pr.skills) s
  where a.event_id = p_event_id
  group by lower(s)
  order by count(distinct pr.id) desc, lower(s)
  limit 15;
$$;

create or replace function public.join_by_code(p_code text)
returns table (status text, event_id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user  uuid := auth.uid();
  v_event uuid;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('join_event:' || v_user::text, 0)
  );
  delete from public.event_code_attempts t
  where t.user_id = v_user and t.created_at < now() - interval '1 day';

  if (
    select count(*) from public.event_code_attempts t
    where t.user_id = v_user and t.created_at > now() - interval '15 minutes'
  ) >= 10 then
    return query select 'too_many'::text, null::uuid;
    return;
  end if;

  select e.id into v_event
  from public.event_codes ec
  join public.events e on e.id = ec.event_id
  join public.communities c on c.id = e.community_id
  where c.is_visible and upper(trim(ec.code)) = upper(trim(coalesce(p_code, '')))
  order by e.starts_at desc
  limit 1;

  if v_event is null then
    insert into public.event_code_attempts (user_id) values (v_user);
    return query select 'wrong_code'::text, null::uuid;
    return;
  end if;

  insert into public.event_attendees (event_id, user_id)
  values (v_event, v_user)
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  select e.community_id, v_user from public.events e where e.id = v_event
  on conflict do nothing;

  return query select 'joined'::text, v_event;
end;
$$;

create table if not exists public.post_photos (
  path     text primary key check (char_length(path) <= 200),
  post_id  uuid not null references public.posts(id) on delete cascade,
  position smallint not null check (position between 0 and 3),
  width    int not null check (width between 1 and 20000),
  height   int not null check (height between 1 and 20000),
  unique (post_id, position)
);

alter table public.post_photos enable row level security;

drop policy if exists "fotograf gonderisiyle gorunur" on public.post_photos;
create policy "fotograf gonderisiyle gorunur" on public.post_photos
  for select using (exists (select 1 from public.posts p where p.id = post_id));

drop policy if exists "kendi gonderisine fotograf ekle" on public.post_photos;
create policy "kendi gonderisine fotograf ekle" on public.post_photos
  for insert with check (
    split_part(path, '/', 1) = auth.uid()::text
    and exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
  );

revoke all on public.post_photos from anon, authenticated;
grant select, insert on public.post_photos to authenticated;

create or replace function public.create_post(
  p_content         text,
  p_code_snippet    text default null,
  p_code_language   text default null,
  p_event_id        uuid default null,
  p_is_announcement boolean default false,
  p_photos          jsonb default '[]'
)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.posts
    (author_id, content, code_snippet, code_language, event_id, is_announcement)
  values
    (auth.uid(), p_content, p_code_snippet, p_code_language, p_event_id, p_is_announcement)
  returning id into v_id;

  insert into public.post_photos (path, post_id, position, width, height)
  select photo.value ->> 'path', v_id, photo.ordinality - 1,
         (photo.value ->> 'width')::int, (photo.value ->> 'height')::int
  from jsonb_array_elements(p_photos) with ordinality photo;

  return v_id;
end;
$$;

create or replace view public.post_rows with (security_invoker = true) as
select
  p.id,
  p.content,
  p.code_snippet,
  p.code_language,
  p.created_at,
  p.author_id,
  pr.username,
  pr.display_name,
  pr.avatar_url,
  (select count(*) from public.likes l where l.post_id = p.id)    as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.likes l
    where l.post_id = p.id and l.user_id = auth.uid()
  ) as liked_by_me,
  p.event_id,
  e.title as event_title,
  p.is_announcement,
  p.edited_at,
  (
    select coalesce(jsonb_agg(
      jsonb_build_object('path', ph.path, 'width', ph.width, 'height', ph.height)
      order by ph.position
    ), '[]')
    from public.post_photos ph where ph.post_id = p.id
  ) as photos
from public.posts p
join public.profiles pr on pr.id = p.author_id
left join public.events e on e.id = p.event_id;

create table if not exists public.photo_trash (
  path       text primary key,
  created_at timestamptz not null default now()
);

alter table public.photo_trash enable row level security;
revoke all on public.photo_trash from anon, authenticated;

create or replace function private.trash_photo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.photo_trash (path) values (old.path) on conflict do nothing;
  return null;
end;
$$;

drop trigger if exists trash_photo on public.post_photos;
create trigger trash_photo after delete on public.post_photos
  for each row execute function private.trash_photo();

create or replace function private.can_clean_photo(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.photo_trash t where t.path = p_path)
    and (
      split_part(p_path, '/', 1) = auth.uid()::text
      or private.moderates_general()
    );
$$;

create or replace function public.get_photo_trash()
returns setof text
language sql stable security definer set search_path = ''
as $$
  select t.path from public.photo_trash t
  where private.can_clean_photo(t.path)
  order by t.created_at
  limit 100;
$$;

create or replace function public.empty_photo_trash(p_paths text[])
returns void
language sql security definer set search_path = ''
as $$
  delete from public.photo_trash t
  where t.path = any (p_paths) and private.can_clean_photo(t.path);
$$;

create or replace function private.can_review_photo(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.post_photos ph
    join public.reports r on r.target_kind = 'post' and r.target_id = ph.post_id
    where ph.path = p_path
      and r.resolved_at is null
      and r.reported_user_id <> auth.uid()
      and private.can_moderate(r.event_id)
  );
$$;

drop function if exists public.get_open_reports();
create function public.get_open_reports()
returns table (
  target_kind    text,
  target_id      uuid,
  post_id        uuid,
  user_id        uuid,
  username       text,
  display_name   text,
  avatar_url     text,
  event_title    text,
  report_count   bigint,
  reasons        text[],
  notes          text[],
  snapshot       text,
  last_report_at timestamptz,
  can_suspend    boolean,
  photos         jsonb
)
language sql stable security definer set search_path = ''
as $$
  select
    r.target_kind,
    r.target_id,
    max(r.post_id::text)::uuid,
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    max(e.title),
    count(*),
    array_agg(distinct r.reason),
    coalesce(array_agg(r.note) filter (where r.note is not null), '{}'),
    max(r.snapshot),
    max(r.created_at),
    private.moderates_general() and not private.is_any_organizer(p.id),
    (
      select coalesce(jsonb_agg(
        jsonb_build_object('path', ph.path, 'width', ph.width, 'height', ph.height)
        order by ph.position
      ), '[]')
      from public.post_photos ph
      where r.target_kind = 'post' and ph.post_id = r.target_id
    )
  from public.reports r
  join public.profiles p on p.id = r.reported_user_id
  left join public.events e on e.id = r.event_id
  where r.resolved_at is null
    and r.reported_user_id <> auth.uid()
    and private.can_moderate(r.event_id)
  group by r.target_kind, r.target_id, p.id
  order by max(r.created_at) desc
  limit 100;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-photos',
  'post-photos',
  false,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.my_photo_files()
returns setof text
language sql stable security definer set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'post-photos'
    and o.name >= auth.uid()::text || '/' and o.name < auth.uid()::text || '0';
$$;

create or replace function public.get_my_photo_paths()
returns setof text
language sql stable security definer set search_path = ''
as $$
  select f from private.my_photo_files() f
  union
  select ph.path from public.post_photos ph
  join public.posts p on p.id = ph.post_id
  where p.author_id = auth.uid()
  union
  select t.path from public.photo_trash t
  where split_part(t.path, '/', 1) = auth.uid()::text;
$$;

drop policy if exists "gonderi fotografi yukle" on storage.objects;
create policy "gonderi fotografi yukle" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'post-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not private.is_suspended()
    and (select count(*) from private.my_photo_files()) < 500
  );

create or replace function private.can_see_photo(p_path text)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from public.post_photos ph where ph.path = p_path);
$$;

revoke execute on function private.can_see_photo(text) from public;
grant execute on function private.can_see_photo(text) to authenticated;

drop policy if exists "gonderi fotografini gor" on storage.objects;
create policy "gonderi fotografini gor" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'post-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or private.can_see_photo(name)
      or private.can_review_photo(name)
      or private.can_clean_photo(name)
    )
  );

drop policy if exists "gonderi fotografini sil" on storage.objects;
create policy "gonderi fotografini sil" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'post-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or private.can_clean_photo(name)
    )
  );

revoke execute on function
  private.trash_photo(), private.can_clean_photo(text), private.can_review_photo(text),
  private.my_photo_files()
from public;
grant execute on function
  private.can_clean_photo(text), private.can_review_photo(text), private.my_photo_files()
to authenticated;

revoke execute on function
  public.valid_skills(text[]), public.search_profiles(text, int),
  public.get_event_attendees(uuid, text, text, int, timestamptz),
  public.get_event_skills(uuid), public.join_by_code(text),
  public.create_post(text, text, text, uuid, boolean, jsonb),
  public.get_photo_trash(), public.empty_photo_trash(text[]), public.get_open_reports(),
  public.get_my_photo_paths()
from public, anon;
grant execute on function
  public.valid_skills(text[]), public.search_profiles(text, int),
  public.get_event_attendees(uuid, text, text, int, timestamptz),
  public.get_event_skills(uuid), public.join_by_code(text),
  public.create_post(text, text, text, uuid, boolean, jsonb),
  public.get_photo_trash(), public.empty_photo_trash(text[]), public.get_open_reports(),
  public.get_my_photo_paths()
to authenticated;

-- 011_messages.sql
create table if not exists public.message_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  is_open boolean not null
);

create table if not exists public.conversations (
  user_id         uuid not null references public.profiles(id) on delete cascade,
  other_id        uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null,
  started_by_me   boolean not null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz,
  read_at         timestamptz,
  cleared_at      timestamptz,
  primary key (user_id, other_id),
  constraint kendinle_konusulmaz check (user_id <> other_id)
);

create unique index if not exists conversations_side_idx
  on public.conversations (conversation_id, user_id);
create index if not exists conversations_inbox_idx
  on public.conversations (user_id, last_message_at desc);
create index if not exists conversations_other_idx on public.conversations (other_id);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  recipient_id    uuid not null references public.profiles(id) on delete cascade,
  content         text not null check (char_length(content) <= 2000 and content ~ '\S'),
  created_at      timestamptz not null default now()
);

create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at desc);
create index if not exists messages_sender_idx on public.messages (sender_id, created_at);
create index if not exists messages_recipient_idx on public.messages (recipient_id);

create or replace function private.conversation_id(p_one uuid, p_two uuid)
returns uuid
language sql immutable set search_path = ''
as $$
  select md5(least(p_one, p_two)::text || greatest(p_one, p_two)::text)::uuid;
$$;

create or replace function private.can_meet(p_one uuid, p_two uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.event_attendees a
    join public.event_attendees b on b.event_id = a.event_id
    where a.user_id = p_one and b.user_id = p_two
  ) or (
    exists (
      select 1 from public.follows f
      where f.follower_id = p_one and f.following_id = p_two
    ) and exists (
      select 1 from public.follows f
      where f.follower_id = p_two and f.following_id = p_one
    )
  );
$$;

create or replace function private.messages_open(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select s.is_open from public.message_settings s where s.user_id = p_user_id), true
  );
$$;

create or replace function private.message_state(p_other uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when auth.uid() is null or p_other = auth.uid()
      or not exists (select 1 from public.profiles p where p.id = p_other)
      or p_other in (select private.hidden_user_ids()) then 'not_found'
    when private.is_suspended() then 'suspended'
    when not private.messages_open(auth.uid()) then 'my_off'
    when not private.can_meet(auth.uid(), p_other) then 'no_tie'
    when not private.messages_open(p_other) then 'off'
    else 'ok'
  end;
$$;

alter table public.message_settings enable row level security;
alter table public.conversations    enable row level security;
alter table public.messages         enable row level security;

drop policy if exists "kendi mesaj ayarini gor" on public.message_settings;
create policy "kendi mesaj ayarini gor" on public.message_settings
  for select using (user_id = auth.uid());

drop policy if exists "kendi konusmalarini gor" on public.conversations;
create policy "kendi konusmalarini gor" on public.conversations
  for select using (
    user_id = auth.uid()
    and other_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "mesaji iki kisi okur" on public.messages;
create policy "mesaji iki kisi okur" on public.messages
  for select using (
    (sender_id = auth.uid() or recipient_id = auth.uid())
    and sender_id <> all (array(select private.hidden_user_ids()))
    and recipient_id <> all (array(select private.hidden_user_ids()))
    and created_at > coalesce(
      (
        select c.cleared_at from public.conversations c
        where c.conversation_id = messages.conversation_id and c.user_id = auth.uid()
      ),
      '-infinity'
    )
  );

drop policy if exists "kendi mesajini sil" on public.messages;
create policy "kendi mesajini sil" on public.messages
  for delete using (sender_id = auth.uid());

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('comment', 'like', 'follow', 'event_post', 'announcement', 'report', 'message'));

create unique index if not exists notifications_message_idx
  on public.notifications (user_id, actor_id) where kind = 'message';

create or replace view public.notification_rows with (security_invoker = true) as
select
  n.id,
  n.kind,
  n.created_at,
  n.read_at is not null as is_read,
  n.actor_id,
  a.username,
  a.display_name,
  a.avatar_url,
  n.post_id,
  n.event_id,
  e.title as event_title,
  left(coalesce(c.content, p.content), 140) as excerpt
from public.notifications n
join public.profiles a on a.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.events e on e.id = n.event_id
where case
  when n.kind in ('follow', 'report', 'message') then true
  when n.kind = 'event_post'                     then public.can_enter_event(n.event_id)
  when n.kind = 'comment'                        then p.id is not null and c.id is not null
  else p.id is not null
end;

create or replace function public.send_message(p_user_id uuid, p_content text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_id    uuid := private.conversation_id(v_user, p_user_id);
  v_state text := private.message_state(p_user_id);
  v_now   timestamptz;
begin
  if v_state <> 'ok' then
    return v_state;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('send_message:' || v_user::text, 0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('conversation:' || v_id::text, 0)
  );
  v_now := clock_timestamp();

  if (
    select count(*) from public.messages m
    where m.sender_id = v_user and m.created_at > v_now - interval '1 minute'
  ) >= 30 then
    return 'too_fast';
  end if;

  if not exists (
    select 1 from public.conversations c where c.user_id = v_user and c.other_id = p_user_id
  ) and (
    select count(*) from public.conversations c
    where c.user_id = v_user and c.started_by_me and c.created_at > v_now - interval '1 day'
  ) >= 30 then
    return 'too_many_new';
  end if;

  insert into public.messages (conversation_id, sender_id, recipient_id, content, created_at)
  values (v_id, v_user, p_user_id, p_content, v_now);

  insert into public.conversations
    (user_id, other_id, conversation_id, started_by_me, last_message_at, read_at)
  values
    (v_user, p_user_id, v_id, true, v_now, v_now),
    (p_user_id, v_user, v_id, false, v_now, null)
  on conflict (user_id, other_id) do update set
    last_message_at = excluded.last_message_at,
    read_at = coalesce(excluded.read_at, public.conversations.read_at);

  insert into public.notifications (user_id, actor_id, kind)
  values (p_user_id, v_user, 'message')
  on conflict (user_id, actor_id) where kind = 'message'
  do update set created_at = now(), read_at = null;

  return 'sent';
end;
$$;

create or replace function public.get_messages(
  p_user_id uuid,
  p_limit   int default 30,
  p_before  timestamptz default null
)
returns table (id uuid, sender_id uuid, content text, created_at timestamptz)
language sql stable
as $$
  select m.id, m.sender_id, m.content, m.created_at
  from public.messages m
  where m.conversation_id = private.conversation_id(auth.uid(), p_user_id)
    and (p_before is null or m.created_at < p_before)
  order by m.created_at desc
  limit least(p_limit, 50);
$$;

create or replace function public.get_conversations(
  p_limit  int default 30,
  p_before timestamptz default null
)
returns table (
  user_id         uuid,
  username        text,
  display_name    text,
  avatar_url      text,
  last_message    text,
  last_is_mine    boolean,
  last_message_at timestamptz,
  is_unread       boolean
)
language sql stable
as $$
  select
    p.id, p.username, p.display_name, p.avatar_url,
    left(last.content, 140),
    last.sender_id = auth.uid(),
    c.last_message_at,
    last.sender_id <> auth.uid() and last.created_at > coalesce(c.read_at, '-infinity')
  from public.conversations c
  join public.profiles p on p.id = c.other_id
  cross join lateral (
    select m.content, m.sender_id, m.created_at
    from public.messages m
    where m.conversation_id = c.conversation_id
    order by m.created_at desc
    limit 1
  ) last
  where p_before is null or c.last_message_at < p_before
  order by c.last_message_at desc
  limit least(p_limit, 50);
$$;

create or replace function public.unread_conversation_count()
returns bigint
language sql stable
as $$
  select count(*)
  from public.conversations c
  where c.last_message_at > greatest(
      coalesce(c.read_at, '-infinity'), coalesce(c.cleared_at, '-infinity')
    )
    and exists (
      select 1 from public.messages m
      where m.conversation_id = c.conversation_id
        and m.sender_id = c.other_id
        and m.created_at > coalesce(c.read_at, '-infinity')
    );
$$;

create or replace function public.get_conversation(p_user_id uuid)
returns table (status text, last_message_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select s.status, case when s.status <> 'not_found' then (
    select c.last_message_at from public.conversations c
    where c.user_id = auth.uid() and c.other_id = p_user_id
      and c.last_message_at > coalesce(c.cleared_at, '-infinity')
  ) end
  from (select private.message_state(p_user_id) as status) s;
$$;

create or replace function public.mark_conversation_read(p_user_id uuid, p_until timestamptz)
returns void
language sql security definer set search_path = ''
as $$
  update public.conversations c
  set read_at = greatest(c.read_at, least(p_until, clock_timestamp()))
  where c.user_id = auth.uid() and c.other_id = p_user_id;

  update public.notifications n
  set read_at = now()
  where n.user_id = auth.uid() and n.actor_id = p_user_id
    and n.kind = 'message' and n.read_at is null and n.created_at <= p_until;
$$;

create or replace function public.clear_conversation(p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := private.conversation_id(auth.uid(), p_user_id);
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('conversation:' || v_id::text, 0)
  );

  update public.conversations c
  set cleared_at = clock_timestamp()
  where c.user_id = auth.uid() and c.other_id = p_user_id;

  delete from public.notifications n
  where n.user_id = auth.uid() and n.actor_id = p_user_id and n.kind = 'message';

  delete from public.messages m
  where m.conversation_id = v_id
    and m.created_at <= (
      select min(coalesce(c.cleared_at, '-infinity')) from public.conversations c
      where c.conversation_id = v_id
    );
end;
$$;

create or replace function private.after_messages_deleted()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.conversations c
  where c.conversation_id in (select g.conversation_id from gone g)
  order by c.conversation_id, c.user_id
  for update;

  update public.conversations c
  set last_message_at = (
    select max(m.created_at) from public.messages m where m.conversation_id = c.conversation_id
  )
  where c.conversation_id in (select g.conversation_id from gone g);

  delete from public.notifications n
  using (select distinct g.sender_id, g.recipient_id, g.conversation_id from gone g) g
  where n.kind = 'message' and n.user_id = g.recipient_id and n.actor_id = g.sender_id
    and not exists (
      select 1
      from public.messages m
      join public.conversations c
        on c.conversation_id = m.conversation_id and c.user_id = n.user_id
      where m.conversation_id = g.conversation_id
        and m.sender_id = n.actor_id
        and m.created_at > coalesce(c.cleared_at, '-infinity')
        and (n.read_at is not null or m.created_at > coalesce(c.read_at, '-infinity'))
    );
  return null;
end;
$$;

drop trigger if exists after_messages_deleted on public.messages;
create trigger after_messages_deleted after delete on public.messages
  referencing old table as gone
  for each statement execute function private.after_messages_deleted();

create or replace function public.set_messages_open(p_on boolean)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.message_settings (user_id, is_open)
  values (auth.uid(), p_on)
  on conflict (user_id) do update set is_open = excluded.is_open;
$$;

alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check
  check (target_kind in ('post', 'comment', 'user', 'message'));

create or replace function public.report_content(
  p_kind      text,
  p_target_id uuid,
  p_reason    text,
  p_note      text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_author uuid;
  v_event  uuid;
  v_post   uuid;
  v_text   text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  if p_kind = 'post' then
    select p.author_id, p.event_id, p.id, concat_ws(E'\n', p.content, p.code_snippet)
    into v_author, v_event, v_post, v_text
    from public.posts p where p.id = p_target_id;
  elsif p_kind = 'comment' then
    select c.author_id, p.event_id, p.id, c.content
    into v_author, v_event, v_post, v_text
    from public.comments c join public.posts p on p.id = c.post_id
    where c.id = p_target_id;
  elsif p_kind = 'message' then
    select m.sender_id, m.content
    into v_author, v_text
    from public.messages m where m.id = p_target_id and m.recipient_id = v_user;
  elsif p_kind = 'user' then
    select p.id, concat_ws(E'\n', p.display_name, p.headline, p.bio)
    into v_author, v_text
    from public.profiles p where p.id = p_target_id;
  end if;

  if v_author is null or (v_event is not null and not public.can_enter_event(v_event)) then
    raise exception 'Icerik bulunamadi';
  end if;
  if v_author = v_user then
    raise exception 'Kendini sikayet edemezsin';
  end if;
  if (
    select count(*) from public.reports r
    where r.reporter_id = v_user and r.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'Bugunluk sikayet siniri doldu';
  end if;

  insert into public.reports
    (reporter_id, target_kind, target_id, reported_user_id, event_id, post_id, reason, note, snapshot)
  values
    (v_user, p_kind, p_target_id, v_author, v_event, v_post, p_reason,
     nullif(trim(p_note), ''), left(v_text, 2000))
  on conflict do nothing;

  if found then
    insert into public.notifications (user_id, actor_id, kind)
    select distinct m.user_id, v_author, 'report'
    from public.community_members m
    join public.communities c on c.id = m.community_id
    where m.role = 'organizer'
      and m.user_id not in (v_author, v_user)
      and case
        when v_event is null then c.moderates_general
        else c.id = (select e.community_id from public.events e where e.id = v_event)
      end
    on conflict (user_id, actor_id) where kind = 'report'
    do update set created_at = now(), read_at = null;
  end if;
end;
$$;

create or replace function public.resolve_report(p_kind text, p_target_id uuid, p_action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reported uuid;
begin
  select r.reported_user_id into v_reported
  from public.reports r
  where r.target_kind = p_kind and r.target_id = p_target_id
    and r.resolved_at is null
    and r.reported_user_id <> auth.uid()
    and private.can_moderate(r.event_id)
  limit 1;

  if v_reported is null then
    raise exception 'Bu sikayet kapanmis ya da yetkin yok';
  end if;
  if p_action not in ('dismiss', 'remove', 'suspend') or (p_action = 'remove' and p_kind = 'user') then
    raise exception 'Gecersiz islem';
  end if;

  if p_action = 'suspend' then
    if not private.moderates_general() or private.is_any_organizer(v_reported) then
      raise exception 'Bu kisinin yazmasini durduramazsin';
    end if;
    insert into public.suspensions (user_id, created_by)
    values (v_reported, auth.uid())
    on conflict do nothing;
  end if;

  if p_action <> 'dismiss' then
    if p_kind = 'post' then
      delete from public.posts p where p.id = p_target_id;
    elsif p_kind = 'comment' then
      delete from public.comments c where c.id = p_target_id;
    elsif p_kind = 'message' then
      delete from public.messages m where m.id = p_target_id;
    end if;
  end if;

  update public.reports r
  set resolved_at = now(), resolved_by = auth.uid(), resolution = p_action, snapshot = null
  where r.target_kind = p_kind and r.target_id = p_target_id and r.resolved_at is null;
end;
$$;

revoke all on public.message_settings, public.conversations, public.messages
from anon, authenticated;
grant select         on public.message_settings to authenticated;
grant select         on public.conversations    to authenticated;
grant select, delete on public.messages         to authenticated;

revoke execute on function
  private.conversation_id(uuid, uuid), private.can_meet(uuid, uuid),
  private.messages_open(uuid), private.message_state(uuid), private.after_messages_deleted()
from public;
grant execute on function private.conversation_id(uuid, uuid) to authenticated;

revoke execute on function
  public.send_message(uuid, text), public.get_messages(uuid, int, timestamptz),
  public.get_conversations(int, timestamptz), public.unread_conversation_count(),
  public.get_conversation(uuid), public.mark_conversation_read(uuid, timestamptz),
  public.clear_conversation(uuid), public.set_messages_open(boolean)
from public, anon;
grant execute on function
  public.send_message(uuid, text), public.get_messages(uuid, int, timestamptz),
  public.get_conversations(int, timestamptz), public.unread_conversation_count(),
  public.get_conversation(uuid), public.mark_conversation_read(uuid, timestamptz),
  public.clear_conversation(uuid), public.set_messages_open(boolean)
to authenticated;

-- 012_organizers.sql
alter table public.community_members
  add column if not exists is_owner boolean not null default false;

update public.community_members m
set is_owner = true
where m.role = 'organizer'
  and not exists (
    select 1 from public.community_members o
    where o.community_id = m.community_id and o.is_owner
  )
  and m.user_id = (
    select f.user_id from public.community_members f
    where f.community_id = m.community_id and f.role = 'organizer'
    order by f.created_at, f.user_id
    limit 1
  );

create unique index if not exists community_members_owner_idx
  on public.community_members (community_id) where is_owner;

create or replace function private.keep_one_owner()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.role <> 'organizer' then
    new.is_owner := false;
  elsif not exists (
    select 1 from public.community_members m
    where m.community_id = new.community_id and m.is_owner
  ) then
    new.is_owner := true;
  end if;
  return new;
end;
$$;

drop trigger if exists keep_one_owner on public.community_members;
create trigger keep_one_owner before insert or update on public.community_members
  for each row execute function private.keep_one_owner();

create or replace function private.pass_ownership()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.community_members m
  set is_owner = true
  where m.community_id = old.community_id
    and m.user_id = (
      select f.user_id from public.community_members f
      where f.community_id = old.community_id and f.role = 'organizer'
      order by f.created_at, f.user_id
      limit 1
    )
    and not exists (
      select 1 from public.community_members o
      where o.community_id = old.community_id and o.is_owner
    );
  return null;
end;
$$;

drop trigger if exists pass_ownership_on_delete on public.community_members;
create trigger pass_ownership_on_delete after delete on public.community_members
  for each row when (old.is_owner) execute function private.pass_ownership();

drop trigger if exists pass_ownership_on_update on public.community_members;
create trigger pass_ownership_on_update after update on public.community_members
  for each row when (old.is_owner and not new.is_owner)
  execute function private.pass_ownership();

create or replace function private.is_owner(p_community_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community_members m
    where m.community_id = p_community_id and m.user_id = auth.uid() and m.is_owner
  );
$$;

create or replace function public.get_organizers(p_community_id uuid)
returns table (
  id           uuid,
  username     text,
  display_name text,
  avatar_url   text,
  headline     text,
  is_owner     boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.avatar_url, p.headline, m.is_owner
  from public.community_members m
  join public.profiles p on p.id = m.user_id
  where m.community_id = p_community_id and m.role = 'organizer'
    and public.is_organizer(p_community_id)
  order by m.is_owner desc, m.created_at, p.username;
$$;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in (
    'comment', 'like', 'follow', 'event_post', 'announcement', 'report', 'message', 'organizer'
  ));

create unique index if not exists notifications_organizer_idx
  on public.notifications (user_id, actor_id) where kind = 'organizer';

create or replace view public.notification_rows with (security_invoker = true) as
select
  n.id,
  n.kind,
  n.created_at,
  n.read_at is not null as is_read,
  n.actor_id,
  a.username,
  a.display_name,
  a.avatar_url,
  n.post_id,
  n.event_id,
  e.title as event_title,
  left(coalesce(c.content, p.content), 140) as excerpt
from public.notifications n
join public.profiles a on a.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.events e on e.id = n.event_id
where case
  when n.kind in ('follow', 'report', 'message', 'organizer') then true
  when n.kind = 'event_post' then public.can_enter_event(n.event_id)
  when n.kind = 'comment'    then p.id is not null and c.id is not null
  else p.id is not null
end;

create or replace function public.set_organizer(
  p_community_id uuid,
  p_user_id      uuid,
  p_on           boolean
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner(p_community_id) then
    raise exception 'Organizatorleri yalnizca topluluk sorumlusu degistirebilir';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Kendi yetkini degistiremezsin';
  end if;

  if p_on then
    if exists (select 1 from public.suspensions s where s.user_id = p_user_id) then
      return 'suspended';
    end if;

    insert into public.community_members (community_id, user_id, role)
    values (p_community_id, p_user_id, 'organizer')
    on conflict (community_id, user_id) do update set role = 'organizer';

    insert into public.notifications (user_id, actor_id, kind)
    values (p_user_id, auth.uid(), 'organizer')
    on conflict (user_id, actor_id) where kind = 'organizer'
    do update set created_at = now(), read_at = null;
  else
    update public.community_members m
    set role = 'member'
    where m.community_id = p_community_id and m.user_id = p_user_id;

    delete from public.notifications n
    where n.user_id = p_user_id
      and n.kind in ('organizer', 'report')
      and not private.is_any_organizer(p_user_id);
  end if;
  return 'done';
end;
$$;

create table if not exists public.event_removals (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_removals_user_idx on public.event_removals (user_id);

alter table public.event_removals enable row level security;
revoke all on public.event_removals from anon, authenticated;

drop policy if exists "etkinlikten ayril" on public.event_attendees;
create policy "etkinlikten ayril" on public.event_attendees
  for delete using (user_id = auth.uid());

create or replace function public.remove_attendee(p_event_id uuid, p_user_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_manage_event(p_event_id) then
    raise exception 'Bu etkinligi yonetme yetkin yok';
  end if;
  if exists (
    select 1
    from public.community_members m
    join public.events e on e.community_id = m.community_id
    where e.id = p_event_id and m.user_id = p_user_id and m.role = 'organizer'
  ) then
    return 'organizer';
  end if;

  insert into public.event_removals (event_id, user_id)
  values (p_event_id, p_user_id)
  on conflict do nothing;

  delete from public.event_attendees a
  where a.event_id = p_event_id and a.user_id = p_user_id;
  return 'done';
end;
$$;

create or replace function public.get_removed_attendees(p_event_id uuid)
returns table (id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.avatar_url
  from public.event_removals r
  join public.profiles p on p.id = r.user_id
  where r.event_id = p_event_id and public.can_manage_event(p_event_id)
  order by r.created_at desc;
$$;

create or replace function public.allow_attendee(p_event_id uuid, p_user_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.event_removals r
  where r.event_id = p_event_id and r.user_id = p_user_id
    and public.can_manage_event(p_event_id);
$$;

create or replace function private.refuse_removed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.event_removals r
    where r.event_id = new.event_id and r.user_id = new.user_id
  ) then
    raise exception 'Bu etkinlikten cikarildin';
  end if;
  return new;
end;
$$;

drop trigger if exists refuse_removed on public.event_attendees;
create trigger refuse_removed before insert on public.event_attendees
  for each row execute function private.refuse_removed();

create or replace function public.join_event(p_event_id uuid, p_code text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user      uuid := auth.uid();
  v_community uuid;
  v_code      text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  select e.community_id into v_community
  from public.events e
  join public.communities c on c.id = e.community_id
  where e.id = p_event_id and c.is_visible;

  if v_community is null then
    return 'not_found';
  end if;

  select ec.code into v_code from public.event_codes ec where ec.event_id = p_event_id;

  if v_code is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('join_event:' || v_user::text, 0)
    );
    delete from public.event_code_attempts t
    where t.user_id = v_user and t.created_at < now() - interval '1 day';

    if (
      select count(*) from public.event_code_attempts t
      where t.user_id = v_user and t.created_at > now() - interval '15 minutes'
    ) >= 10 then
      return 'too_many';
    end if;

    if upper(trim(coalesce(p_code, ''))) <> upper(trim(v_code)) then
      insert into public.event_code_attempts (user_id) values (v_user);
      return 'wrong_code';
    end if;
  end if;

  if exists (
    select 1 from public.event_removals r
    where r.event_id = p_event_id and r.user_id = v_user
  ) then
    return 'removed';
  end if;

  insert into public.event_attendees (event_id, user_id)
  values (p_event_id, v_user)
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  values (v_community, v_user)
  on conflict do nothing;

  return 'joined';
end;
$$;

create or replace function public.join_by_code(p_code text)
returns table (status text, event_id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user  uuid := auth.uid();
  v_event uuid;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('join_event:' || v_user::text, 0)
  );
  delete from public.event_code_attempts t
  where t.user_id = v_user and t.created_at < now() - interval '1 day';

  if (
    select count(*) from public.event_code_attempts t
    where t.user_id = v_user and t.created_at > now() - interval '15 minutes'
  ) >= 10 then
    return query select 'too_many'::text, null::uuid;
    return;
  end if;

  select e.id into v_event
  from public.event_codes ec
  join public.events e on e.id = ec.event_id
  join public.communities c on c.id = e.community_id
  where c.is_visible and upper(trim(ec.code)) = upper(trim(coalesce(p_code, '')))
  order by e.starts_at desc
  limit 1;

  if v_event is null then
    insert into public.event_code_attempts (user_id) values (v_user);
    return query select 'wrong_code'::text, null::uuid;
    return;
  end if;

  if exists (
    select 1 from public.event_removals r where r.event_id = v_event and r.user_id = v_user
  ) then
    return query select 'removed'::text, null::uuid;
    return;
  end if;

  insert into public.event_attendees (event_id, user_id)
  values (v_event, v_user)
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  select e.community_id, v_user from public.events e where e.id = v_event
  on conflict do nothing;

  return query select 'joined'::text, v_event;
end;
$$;

create or replace function public.get_suspended_users()
returns table (id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.avatar_url
  from public.suspensions s
  join public.profiles p on p.id = s.user_id
  where private.moderates_general()
  order by s.created_at desc
  limit 200;
$$;

revoke execute on function
  private.keep_one_owner(), private.pass_ownership(), private.is_owner(uuid),
  private.refuse_removed()
from public;

revoke execute on function
  public.get_organizers(uuid), public.set_organizer(uuid, uuid, boolean),
  public.remove_attendee(uuid, uuid), public.get_removed_attendees(uuid),
  public.allow_attendee(uuid, uuid), public.get_suspended_users()
from public, anon;
grant execute on function
  public.get_organizers(uuid), public.set_organizer(uuid, uuid, boolean),
  public.remove_attendee(uuid, uuid), public.get_removed_attendees(uuid),
  public.allow_attendee(uuid, uuid), public.get_suspended_users()
to authenticated;

-- 013_program_questions_saved.sql
create table if not exists public.event_sessions (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete cascade,
  title       text not null check (char_length(trim(title)) between 3 and 160),
  description text check (char_length(description) <= 2000),
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  created_at  timestamptz not null default now(),
  constraint bitis_baslangictan_sonra check (ends_at > starts_at)
);

create index if not exists event_sessions_event_idx
  on public.event_sessions (event_id, starts_at);

create table if not exists public.session_speakers (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.event_sessions(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete cascade,
  name       text check (char_length(trim(name)) between 2 and 80),
  position   smallint not null check (position between 0 and 9),
  constraint uye_ya_da_ad check ((user_id is null) <> (name is null)),
  unique (session_id, user_id)
);

create index if not exists session_speakers_user_idx on public.session_speakers (user_id);

alter table public.event_sessions   enable row level security;
alter table public.session_speakers enable row level security;

drop policy if exists "program etkinlikle gorunur" on public.event_sessions;
create policy "program etkinlikle gorunur" on public.event_sessions
  for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id));

drop policy if exists "oturumu organizator siler" on public.event_sessions;
create policy "oturumu organizator siler" on public.event_sessions
  for delete to authenticated
  using (public.can_manage_event(event_id));

drop policy if exists "konusmaci oturumla gorunur" on public.session_speakers;
create policy "konusmaci oturumla gorunur" on public.session_speakers
  for select to authenticated
  using (
    exists (select 1 from public.event_sessions s where s.id = session_id)
    and (user_id is null or user_id <> all (array(select private.hidden_user_ids())))
  );

drop policy if exists "konusmaci kendini cikarir" on public.session_speakers;
create policy "konusmaci kendini cikarir" on public.session_speakers
  for delete to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.session_questions (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.event_sessions(id) on delete cascade,
  event_id    uuid not null references public.events(id) on delete cascade,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  content     text not null check (char_length(trim(content)) >= 3 and char_length(content) <= 500),
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);

create index if not exists session_questions_session_idx
  on public.session_questions (session_id, created_at);
create index if not exists session_questions_event_idx  on public.session_questions (event_id);
create index if not exists session_questions_author_idx on public.session_questions (author_id);

create table if not exists public.question_votes (
  question_id uuid not null references public.session_questions(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (question_id, user_id)
);

create index if not exists question_votes_user_idx on public.question_votes (user_id);

alter table public.session_questions enable row level security;
alter table public.question_votes    enable row level security;

drop policy if exists "sorulari icerideki gorur" on public.session_questions;
create policy "sorulari icerideki gorur" on public.session_questions
  for select to authenticated
  using (
    public.can_enter_event(event_id)
    and author_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "soruyu soran ya da organizator siler" on public.session_questions;
create policy "soruyu soran ya da organizator siler" on public.session_questions
  for delete to authenticated
  using (author_id = (select auth.uid()) or public.can_manage_event(event_id));

drop policy if exists "kendi oyunu gor" on public.question_votes;
create policy "kendi oyunu gor" on public.question_votes
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "kendi adina oy ver" on public.question_votes;
create policy "kendi adina oy ver" on public.question_votes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not private.is_suspended()
    and exists (
      select 1 from public.session_questions q
      where q.id = question_id and q.author_id <> (select auth.uid()) and q.answered_at is null
    )
  );

drop policy if exists "kendi oyunu geri al" on public.question_votes;
create policy "kendi oyunu geri al" on public.question_votes
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function private.vote_count(p_question_id uuid)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select count(*) from public.question_votes v where v.question_id = p_question_id;
$$;

create table if not exists public.saved_posts (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  post_id    uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create index if not exists saved_posts_list_idx on public.saved_posts (user_id, created_at desc);
create index if not exists saved_posts_post_idx on public.saved_posts (post_id);

alter table public.saved_posts enable row level security;

drop policy if exists "kendi kaydettigini gor" on public.saved_posts;
create policy "kendi kaydettigini gor" on public.saved_posts
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "gordugun gonderiyi kaydet" on public.saved_posts;
create policy "gordugun gonderiyi kaydet" on public.saved_posts
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = post_id)
  );

drop policy if exists "kaydi kaldir" on public.saved_posts;
create policy "kaydi kaldir" on public.saved_posts
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace view public.post_rows with (security_invoker = true) as
select
  p.id,
  p.content,
  p.code_snippet,
  p.code_language,
  p.created_at,
  p.author_id,
  pr.username,
  pr.display_name,
  pr.avatar_url,
  (select count(*) from public.likes l where l.post_id = p.id)    as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.likes l
    where l.post_id = p.id and l.user_id = auth.uid()
  ) as liked_by_me,
  p.event_id,
  e.title as event_title,
  p.is_announcement,
  p.edited_at,
  (
    select coalesce(jsonb_agg(
      jsonb_build_object('path', ph.path, 'width', ph.width, 'height', ph.height)
      order by ph.position
    ), '[]')
    from public.post_photos ph where ph.post_id = p.id
  ) as photos,
  (
    select s.created_at from public.saved_posts s
    where s.post_id = p.id and s.user_id = auth.uid()
  ) as saved_at
from public.posts p
join public.profiles pr on pr.id = p.author_id
left join public.events e on e.id = p.event_id;

create or replace function public.get_saved_posts(
  p_limit  int default 20,
  p_before timestamptz default null
)
returns setof public.post_rows
language sql stable
as $$
  select r.*
  from public.saved_posts s
  join public.post_rows r on r.id = s.post_id
  where s.user_id = auth.uid()
    and (p_before is null or s.created_at < p_before)
  order by s.created_at desc
  limit least(p_limit, 50);
$$;

alter table public.notifications
  add column if not exists session_id uuid references public.event_sessions(id) on delete cascade;

create index if not exists notifications_session_idx on public.notifications (session_id);

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in (
    'comment', 'like', 'follow', 'event_post', 'announcement', 'report', 'message', 'organizer',
    'speaker', 'question'
  ));

create unique index if not exists notifications_speaker_idx
  on public.notifications (user_id, session_id) where kind = 'speaker';
create unique index if not exists notifications_question_idx
  on public.notifications (user_id, session_id) where kind = 'question';

create or replace view public.notification_rows with (security_invoker = true) as
select
  n.id,
  n.kind,
  n.created_at,
  n.read_at is not null as is_read,
  n.actor_id,
  a.username,
  a.display_name,
  a.avatar_url,
  n.post_id,
  n.event_id,
  e.title as event_title,
  left(coalesce(c.content, p.content, s.title), 140) as excerpt,
  n.session_id
from public.notifications n
join public.profiles a on a.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.events e on e.id = n.event_id
left join public.event_sessions s on s.id = n.session_id
where case
  when n.kind in ('follow', 'report', 'message', 'organizer') then true
  when n.kind = 'event_post' then public.can_enter_event(n.event_id)
  when n.kind = 'comment'    then p.id is not null and c.id is not null
  when n.kind = 'speaker'    then s.id is not null
  when n.kind = 'question'   then s.id is not null and public.can_enter_event(s.event_id)
  else p.id is not null
end;

create or replace function private.after_speaker_removed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.notifications n
  where n.session_id = old.session_id and n.user_id = old.user_id;
  return null;
end;
$$;

drop trigger if exists after_speaker_removed on public.session_speakers;
create trigger after_speaker_removed after delete on public.session_speakers
  for each row when (old.user_id is not null)
  execute function private.after_speaker_removed();

create or replace function public.get_event_sessions(
  p_event_id   uuid default null,
  p_session_id uuid default null
)
returns table (
  id             uuid,
  event_id       uuid,
  event_title    text,
  title          text,
  description    text,
  starts_at      timestamptz,
  ends_at        timestamptz,
  speakers       jsonb,
  question_count bigint
)
language sql stable
as $$
  select
    s.id, s.event_id, e.title, s.title, s.description, s.starts_at, s.ends_at,
    (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'user_id', sp.user_id,
          'username', pr.username,
          'name', coalesce(pr.display_name, pr.username, sp.name),
          'avatar_url', pr.avatar_url
        ) order by sp.position
      ), '[]')
      from public.session_speakers sp
      left join public.profiles pr on pr.id = sp.user_id
      where sp.session_id = s.id
    ),
    (
      select count(*) from public.session_questions q
      where q.session_id = s.id and q.answered_at is null
    )
  from public.event_sessions s
  join public.events e on e.id = s.event_id
  where (p_event_id is not null or p_session_id is not null)
    and (p_event_id is null or s.event_id = p_event_id)
    and (p_session_id is null or s.id = p_session_id)
  order by s.starts_at, s.created_at
  limit 100;
$$;

create or replace function public.save_session(
  p_session_id  uuid,
  p_event_id    uuid,
  p_title       text,
  p_description text,
  p_starts_at   timestamptz,
  p_ends_at     timestamptz,
  p_speakers    jsonb default '[]'
)
returns table (status text, session_id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user    uuid := auth.uid();
  v_id      uuid := coalesce(p_session_id, gen_random_uuid());
  v_members uuid[];
  v_new     uuid[];
begin
  if not public.can_manage_event(p_event_id) then
    raise exception 'Bu etkinligi yonetme yetkin yok';
  end if;
  if jsonb_typeof(p_speakers) <> 'array' or jsonb_array_length(p_speakers) > 10 then
    raise exception 'En cok 10 konusmaci';
  end if;

  select coalesce(array_agg((x.value ->> 'user_id')::uuid), '{}') into v_members
  from jsonb_array_elements(p_speakers) x
  where x.value ->> 'user_id' is not null;

  if exists (
    select 1 from public.event_removals r
    where r.event_id = p_event_id and r.user_id = any (v_members)
  ) then
    return query select 'removed_member'::text, null::uuid;
    return;
  end if;

  if p_session_id is null then
    if (
      select count(*) from public.event_sessions s where s.event_id = p_event_id
    ) >= 100 then
      raise exception 'Bir etkinlikte en cok 100 oturum olabilir';
    end if;
    insert into public.event_sessions (id, event_id, title, description, starts_at, ends_at)
    values (v_id, p_event_id, trim(p_title), nullif(trim(p_description), ''), p_starts_at, p_ends_at);
  else
    update public.event_sessions s
    set title = trim(p_title), description = nullif(trim(p_description), ''),
        starts_at = p_starts_at, ends_at = p_ends_at
    where s.id = p_session_id and s.event_id = p_event_id;
    if not found then
      raise exception 'Oturum bulunamadi';
    end if;
  end if;

  if (select count(distinct m) from unnest(v_members) m) <> cardinality(v_members) then
    raise exception 'Ayni uye iki kez eklenemez';
  end if;

  select coalesce(array_agg(m), '{}') into v_new
  from unnest(v_members) m
  where not exists (
    select 1 from public.session_speakers sp where sp.session_id = v_id and sp.user_id = m
  );
  if exists (
    select 1 from unnest(v_new) m
    where m in (select private.hidden_user_ids())
      or not exists (select 1 from public.profiles p where p.id = m)
  ) then
    raise exception 'Uye bulunamadi';
  end if;

  delete from public.session_speakers sp
  where sp.session_id = v_id
    and (
      sp.user_id is null
      or (sp.user_id <> all (v_members) and sp.user_id not in (select private.hidden_user_ids()))
    );

  insert into public.session_speakers (session_id, user_id, name, position)
  select v_id, (x.value ->> 'user_id')::uuid,
         case when x.value ->> 'user_id' is null then trim(x.value ->> 'name') end,
         x.ordinality - 1
  from jsonb_array_elements(p_speakers) with ordinality x
  on conflict (session_id, user_id) do update set position = excluded.position;

  insert into public.event_attendees (event_id, user_id)
  select p_event_id, m from unnest(v_new) m
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  select e.community_id, m
  from public.events e cross join unnest(v_new) m
  where e.id = p_event_id
  on conflict do nothing;

  insert into public.notifications (user_id, actor_id, kind, event_id, session_id)
  select m, v_user, 'speaker', p_event_id, v_id
  from unnest(v_new) m
  where m <> v_user
  on conflict do nothing;

  return query select 'saved'::text, v_id;
end;
$$;

create or replace function public.get_session_questions(p_session_id uuid)
returns table (
  id           uuid,
  author_id    uuid,
  username     text,
  display_name text,
  avatar_url   text,
  content      text,
  created_at   timestamptz,
  is_answered  boolean,
  vote_count   bigint,
  voted_by_me  boolean
)
language sql stable
as $$
  select
    q.id, q.author_id, p.username, p.display_name, p.avatar_url, q.content, q.created_at,
    q.answered_at is not null,
    private.vote_count(q.id) as votes,
    exists (
      select 1 from public.question_votes v
      where v.question_id = q.id and v.user_id = auth.uid()
    )
  from public.session_questions q
  join public.profiles p on p.id = q.author_id
  where q.session_id = p_session_id
  order by q.answered_at is not null, votes desc, q.created_at
  limit 200;
$$;

create or replace function public.ask_question(p_session_id uuid, p_content text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_event uuid;
begin
  select s.event_id into v_event from public.event_sessions s where s.id = p_session_id;
  if v_user is null or v_event is null or not public.can_enter_event(v_event) then
    raise exception 'Oturum bulunamadi';
  end if;
  if private.is_suspended() then
    return 'suspended';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ask_question:' || v_user::text, 0)
  );
  if (
    select count(*) from public.session_questions q
    where q.session_id = p_session_id and q.author_id = v_user
  ) >= 10 then
    return 'too_many';
  end if;

  insert into public.session_questions (session_id, event_id, author_id, content)
  values (p_session_id, v_event, v_user, trim(p_content));

  insert into public.notifications (user_id, actor_id, kind, event_id, session_id)
  select sp.user_id, v_user, 'question', v_event, p_session_id
  from public.session_speakers sp
  where sp.session_id = p_session_id and sp.user_id <> v_user
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = sp.user_id and b.blocked_id = v_user)
         or (b.blocker_id = v_user and b.blocked_id = sp.user_id)
    )
  on conflict (user_id, session_id) where kind = 'question'
  do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;

  return 'asked';
end;
$$;

create or replace function public.set_question_answered(p_question_id uuid, p_on boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.session_questions q
  set answered_at = case when p_on then now() end
  where q.id = p_question_id and public.can_manage_event(q.event_id);
  if not found then
    raise exception 'Bu soruyu isaretleme yetkin yok';
  end if;
end;
$$;

create or replace function public.remove_attendee(p_event_id uuid, p_user_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_manage_event(p_event_id) then
    raise exception 'Bu etkinligi yonetme yetkin yok';
  end if;
  if exists (
    select 1
    from public.community_members m
    join public.events e on e.community_id = m.community_id
    where e.id = p_event_id and m.user_id = p_user_id and m.role = 'organizer'
  ) then
    return 'organizer';
  end if;

  insert into public.event_removals (event_id, user_id)
  values (p_event_id, p_user_id)
  on conflict do nothing;

  delete from public.session_speakers sp
  using public.event_sessions s
  where s.id = sp.session_id and s.event_id = p_event_id and sp.user_id = p_user_id;

  delete from public.event_attendees a
  where a.event_id = p_event_id and a.user_id = p_user_id;
  return 'done';
end;
$$;

alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check
  check (target_kind in ('post', 'comment', 'user', 'message', 'question'));

create or replace function public.report_content(
  p_kind      text,
  p_target_id uuid,
  p_reason    text,
  p_note      text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_author uuid;
  v_event  uuid;
  v_post   uuid;
  v_text   text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  if p_kind = 'post' then
    select p.author_id, p.event_id, p.id, concat_ws(E'\n', p.content, p.code_snippet)
    into v_author, v_event, v_post, v_text
    from public.posts p where p.id = p_target_id;
  elsif p_kind = 'comment' then
    select c.author_id, p.event_id, p.id, c.content
    into v_author, v_event, v_post, v_text
    from public.comments c join public.posts p on p.id = c.post_id
    where c.id = p_target_id;
  elsif p_kind = 'question' then
    select q.author_id, q.event_id, q.content
    into v_author, v_event, v_text
    from public.session_questions q where q.id = p_target_id;
  elsif p_kind = 'message' then
    select m.sender_id, m.content
    into v_author, v_text
    from public.messages m where m.id = p_target_id and m.recipient_id = v_user;
  elsif p_kind = 'user' then
    select p.id, concat_ws(E'\n', p.display_name, p.headline, p.bio)
    into v_author, v_text
    from public.profiles p where p.id = p_target_id;
  end if;

  if v_author is null or (v_event is not null and not public.can_enter_event(v_event)) then
    raise exception 'Icerik bulunamadi';
  end if;
  if v_author = v_user then
    raise exception 'Kendini sikayet edemezsin';
  end if;
  if (
    select count(*) from public.reports r
    where r.reporter_id = v_user and r.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'Bugunluk sikayet siniri doldu';
  end if;

  insert into public.reports
    (reporter_id, target_kind, target_id, reported_user_id, event_id, post_id, reason, note, snapshot)
  values
    (v_user, p_kind, p_target_id, v_author, v_event, v_post, p_reason,
     nullif(trim(p_note), ''), left(v_text, 2000))
  on conflict do nothing;

  if found then
    insert into public.notifications (user_id, actor_id, kind)
    select distinct m.user_id, v_author, 'report'
    from public.community_members m
    join public.communities c on c.id = m.community_id
    where m.role = 'organizer'
      and m.user_id not in (v_author, v_user)
      and case
        when v_event is null then c.moderates_general
        else c.id = (select e.community_id from public.events e where e.id = v_event)
      end
    on conflict (user_id, actor_id) where kind = 'report'
    do update set created_at = now(), read_at = null;
  end if;
end;
$$;

create or replace function public.resolve_report(p_kind text, p_target_id uuid, p_action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reported uuid;
begin
  select r.reported_user_id into v_reported
  from public.reports r
  where r.target_kind = p_kind and r.target_id = p_target_id
    and r.resolved_at is null
    and r.reported_user_id <> auth.uid()
    and private.can_moderate(r.event_id)
  limit 1;

  if v_reported is null then
    raise exception 'Bu sikayet kapanmis ya da yetkin yok';
  end if;
  if p_action not in ('dismiss', 'remove', 'suspend') or (p_action = 'remove' and p_kind = 'user') then
    raise exception 'Gecersiz islem';
  end if;

  if p_action = 'suspend' then
    if not private.moderates_general() or private.is_any_organizer(v_reported) then
      raise exception 'Bu kisinin yazmasini durduramazsin';
    end if;
    insert into public.suspensions (user_id, created_by)
    values (v_reported, auth.uid())
    on conflict do nothing;
  end if;

  if p_action <> 'dismiss' then
    if p_kind = 'post' then
      delete from public.posts p where p.id = p_target_id;
    elsif p_kind = 'comment' then
      delete from public.comments c where c.id = p_target_id;
    elsif p_kind = 'message' then
      delete from public.messages m where m.id = p_target_id;
    elsif p_kind = 'question' then
      delete from public.session_questions q where q.id = p_target_id;
    end if;
  end if;

  update public.reports r
  set resolved_at = now(), resolved_by = auth.uid(), resolution = p_action, snapshot = null
  where r.target_kind = p_kind and r.target_id = p_target_id and r.resolved_at is null;
end;
$$;

revoke all on
  public.event_sessions, public.session_speakers, public.session_questions,
  public.question_votes, public.saved_posts
from anon, authenticated;
grant select, delete on public.event_sessions    to authenticated;
grant select, delete on public.session_speakers  to authenticated;
grant select, delete on public.session_questions to authenticated;
grant select, delete on public.question_votes    to authenticated;
grant insert (question_id, user_id) on public.question_votes to authenticated;
grant select, delete on public.saved_posts       to authenticated;
grant insert (user_id, post_id) on public.saved_posts to authenticated;

revoke execute on function private.vote_count(uuid), private.after_speaker_removed() from public;
grant execute on function private.vote_count(uuid) to authenticated;

revoke execute on function
  public.get_event_sessions(uuid, uuid),
  public.save_session(uuid, uuid, text, text, timestamptz, timestamptz, jsonb),
  public.get_session_questions(uuid), public.ask_question(uuid, text),
  public.set_question_answered(uuid, boolean), public.get_saved_posts(int, timestamptz)
from public, anon;
grant execute on function
  public.get_event_sessions(uuid, uuid),
  public.save_session(uuid, uuid, text, text, timestamptz, timestamptz, jsonb),
  public.get_session_questions(uuid), public.ask_question(uuid, text),
  public.set_question_answered(uuid, boolean), public.get_saved_posts(int, timestamptz)
to authenticated;

-- 014_blog.sql
create table if not exists public.blog_posts (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  title        text not null check (char_length(title) <= 150),
  body         text not null check (char_length(body) <= 50000),
  summary      text not null default '',
  cover_path   text unique check (char_length(cover_path) <= 200),
  cover_width  int check (cover_width between 1 and 20000),
  cover_height int check (cover_height between 1 and 20000),
  published_at timestamptz,
  edited_at    timestamptz,
  created_by   uuid references public.profiles(id) on delete set null,
  updated_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint kapak_eksiksiz check (num_nonnulls(cover_path, cover_width, cover_height) in (0, 3)),
  constraint yayindaki_yazi_dolu check (
    published_at is null or (char_length(title) >= 3 and body ~ '\S')
  )
);

create index if not exists blog_posts_published_idx
  on public.blog_posts (published_at desc) where published_at is not null;
create index if not exists blog_posts_community_idx on public.blog_posts (community_id);

create table if not exists public.blog_likes (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  blog_post_id uuid not null references public.blog_posts(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, blog_post_id)
);
create index if not exists blog_likes_post_idx on public.blog_likes (blog_post_id);

create table if not exists public.blog_saves (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  blog_post_id uuid not null references public.blog_posts(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, blog_post_id)
);
create index if not exists blog_saves_list_idx on public.blog_saves (user_id, created_at desc);
create index if not exists blog_saves_post_idx on public.blog_saves (blog_post_id);

alter table public.comments
  add column if not exists blog_post_id uuid references public.blog_posts(id) on delete cascade;
alter table public.comments alter column post_id drop not null;
alter table public.comments drop constraint if exists yorum_tek_yere_ait;
alter table public.comments add constraint yorum_tek_yere_ait
  check (num_nonnulls(post_id, blog_post_id) = 1);
create index if not exists comments_blog_created_idx
  on public.comments (blog_post_id, created_at) where blog_post_id is not null;

create or replace function private.is_blog_open(p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.blog_posts b
    join public.communities c on c.id = b.community_id
    where b.id = p_id and b.published_at is not null and c.is_visible
  );
$$;

create or replace function private.can_manage_blog_post(p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.blog_posts b
    where b.id = p_id and public.is_organizer(b.community_id)
  );
$$;

create or replace function private.blog_summary(p_body text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := p_body;
begin
  v := regexp_replace(v, '```.*?```', ' ', 'g');
  v := regexp_replace(v, '```.*$', ' ');
  v := regexp_replace(v, '\[([^]\n]*)\]\([^)\n]*\)', '\1', 'g');
  v := regexp_replace(v, '^[ \t]*(#{1,3}|[-*]|\d+\.|>)[ \t]+', '', 'gn');
  v := regexp_replace(v, '\*\*|`', '', 'g');
  v := trim(regexp_replace(v, '\s+', ' ', 'g'));
  if char_length(v) > 200 then
    v := regexp_replace(left(v, 200), '\s+\S*$', '') || '…';
  end if;
  return v;
end;
$$;

alter table public.blog_posts enable row level security;
alter table public.blog_likes enable row level security;
alter table public.blog_saves enable row level security;

drop policy if exists "yazilari organizatorler gorur" on public.blog_posts;
create policy "yazilari organizatorler gorur" on public.blog_posts
  for select to authenticated using (public.is_organizer(community_id));

drop policy if exists "kendi yazi begenini gor" on public.blog_likes;
create policy "kendi yazi begenini gor" on public.blog_likes
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "yayindaki yaziyi begen" on public.blog_likes;
create policy "yayindaki yaziyi begen" on public.blog_likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not private.is_suspended()
    and private.is_blog_open(blog_post_id)
  );
drop policy if exists "yazi begenisini geri al" on public.blog_likes;
create policy "yazi begenisini geri al" on public.blog_likes
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "kaydettigin yaziyi gor" on public.blog_saves;
create policy "kaydettigin yaziyi gor" on public.blog_saves
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "yayindaki yaziyi kaydet" on public.blog_saves;
create policy "yayindaki yaziyi kaydet" on public.blog_saves
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_blog_open(blog_post_id));
drop policy if exists "yazi kaydini kaldir" on public.blog_saves;
create policy "yazi kaydini kaldir" on public.blog_saves
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "yorumlar okunabilir" on public.comments;
create policy "yorumlar okunabilir" on public.comments
  for select using (
    case
      when post_id is not null then exists (select 1 from public.posts p where p.id = post_id)
      else private.is_blog_open(blog_post_id)
    end
    and author_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "kendi adina yorum yap" on public.comments;
create policy "kendi adina yorum yap" on public.comments
  for insert with check (
    auth.uid() = author_id
    and not private.is_suspended()
    and case
      when post_id is not null then exists (select 1 from public.posts p where p.id = post_id)
      else private.is_blog_open(blog_post_id)
    end
  );

drop policy if exists "yazidaki yorumu organizator siler" on public.comments;
create policy "yazidaki yorumu organizator siler" on public.comments
  for delete to authenticated
  using (blog_post_id is not null and private.can_manage_blog_post(blog_post_id));

create or replace function public.get_blog_posts(
  p_id     uuid default null,
  p_list   text default 'published',
  p_limit  int default 20,
  p_before timestamptz default null
)
returns table (
  id             uuid,
  community_id   uuid,
  community_name text,
  title          text,
  summary        text,
  body           text,
  cover          jsonb,
  published_at   timestamptz,
  edited_at      timestamptz,
  updated_at     timestamptz,
  like_count     bigint,
  comment_count  bigint,
  liked_by_me    boolean,
  saved_at       timestamptz,
  can_manage     boolean,
  writer_name    text,
  editor_name    text
)
language sql stable security definer set search_path = ''
as $$
  with me as materialized (
    select auth.uid() as id, array(select private.hidden_user_ids()) as hidden
  )
  select
    b.id, b.community_id, c.name, b.title, b.summary,
    case when p_id is not null then b.body end,
    case when b.cover_path is not null then
      jsonb_build_object('path', b.cover_path, 'width', b.cover_width, 'height', b.cover_height)
    end,
    b.published_at, b.edited_at,
    case when m.manages then b.updated_at end,
    case when me.id is null then 0 else (
      select count(*) from public.blog_likes l
      where l.blog_post_id = b.id and l.user_id <> all (me.hidden)
    ) end,
    case when me.id is null then 0 else (
      select count(*) from public.comments co
      where co.blog_post_id = b.id and co.author_id <> all (me.hidden)
    ) end,
    exists (
      select 1 from public.blog_likes l where l.blog_post_id = b.id and l.user_id = me.id
    ),
    s.created_at,
    m.manages,
    case when m.manages then coalesce(w.display_name, w.username) end,
    case when m.manages then coalesce(e.display_name, e.username) end
  from public.blog_posts b
  join public.communities c on c.id = b.community_id
  cross join me
  cross join lateral (select public.is_organizer(b.community_id) as manages) m
  left join public.blog_saves s on s.blog_post_id = b.id and s.user_id = me.id
  left join public.profiles w on w.id = b.created_by
  left join public.profiles e on e.id = b.updated_by
  where case
    when p_id is not null then
      b.id = p_id and ((b.published_at is not null and c.is_visible) or m.manages)
    when p_list = 'published' then
      b.published_at is not null and c.is_visible
      and (p_before is null or b.published_at < p_before)
    when p_list = 'saved' then
      s.created_at is not null and b.published_at is not null and c.is_visible
      and (p_before is null or s.created_at < p_before)
    when p_list = 'drafts' then
      b.published_at is null and m.manages
      and (p_before is null or b.updated_at < p_before)
    else false
  end
  order by
    case p_list
      when 'saved' then s.created_at
      when 'drafts' then b.updated_at
      else b.published_at
    end desc
  limit least(p_limit, 50);
$$;

create or replace function public.save_blog_post(
  p_id           uuid,
  p_community_id uuid,
  p_title        text,
  p_body         text,
  p_cover        jsonb,
  p_is_published boolean,
  p_known_at     timestamptz default null
)
returns table (status text, id uuid, updated_at timestamptz, old_cover text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_old     public.blog_posts;
  v_new     public.blog_posts;
  v_title   text := trim(coalesce(p_title, ''));
  v_body    text := coalesce(p_body, '');
  v_path    text := p_cover ->> 'path';
begin
  if p_id is not null then
    select * into v_old from public.blog_posts b where b.id = p_id for update;
  end if;
  if (p_id is not null and v_old.id is null)
     or not public.is_organizer(coalesce(v_old.community_id, p_community_id)) then
    raise exception 'Bu yaziyi duzenleme yetkin yok';
  end if;
  if v_path is not null and split_part(v_path, '/', 1)
     is distinct from coalesce(v_old.community_id, p_community_id)::text then
    raise exception 'Kapak bu toplulugun klasorunde degil';
  end if;
  if p_id is not null and v_old.updated_at is distinct from p_known_at then
    return query select 'conflict'::text, v_old.id, v_old.updated_at, null::text;
    return;
  end if;

  if p_id is null then
    insert into public.blog_posts as b
      (community_id, title, body, summary, cover_path, cover_width, cover_height,
       published_at, created_by, updated_by)
    values
      (p_community_id, v_title, v_body, private.blog_summary(v_body), v_path,
       (p_cover ->> 'width')::int, (p_cover ->> 'height')::int,
       case when p_is_published then now() end, auth.uid(), auth.uid())
    returning * into v_new;
  else
    update public.blog_posts b set
      title = v_title, body = v_body, summary = private.blog_summary(v_body),
      cover_path = v_path,
      cover_width = (p_cover ->> 'width')::int, cover_height = (p_cover ->> 'height')::int,
      published_at = case when p_is_published then coalesce(b.published_at, now()) end,
      edited_at = case
        when not p_is_published or b.published_at is null then null
        when (b.title, b.body, b.cover_path) is distinct from (v_title, v_body, v_path) then now()
        else b.edited_at
      end,
      updated_by = auth.uid(),
      updated_at = clock_timestamp()
    where b.id = p_id
    returning * into v_new;
  end if;

  return query select 'saved'::text, v_new.id, v_new.updated_at,
    case when v_old.cover_path is distinct from v_new.cover_path then v_old.cover_path end;
end;
$$;

create or replace function public.delete_blog_post(p_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_cover text;
begin
  delete from public.blog_posts b
  where b.id = p_id and public.is_organizer(b.community_id)
  returning b.cover_path into v_cover;
  if not found then
    raise exception 'Bu yaziyi silme yetkin yok';
  end if;
  return v_cover;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'blog-covers',
  'blog-covers',
  false,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_blog_cover_open(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.blog_posts b
    join public.communities c on c.id = b.community_id
    where b.cover_path = p_path and b.published_at is not null and c.is_visible
  );
$$;

create or replace function private.can_edit_blog_cover(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community_members m
    where m.user_id = auth.uid() and m.role = 'organizer'
      and m.community_id::text = split_part(p_path, '/', 1)
  );
$$;

create or replace function private.can_add_blog_cover(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_edit_blog_cover(p_path) and (
    select count(*) from storage.objects o
    where o.bucket_id = 'blog-covers'
      and split_part(o.name, '/', 1) = split_part(p_path, '/', 1)
  ) < 1000;
$$;

drop policy if exists "yayindaki kapagi herkes gorur" on storage.objects;
create policy "yayindaki kapagi herkes gorur" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'blog-covers' and public.is_blog_cover_open(name));

drop policy if exists "kapagi organizator gorur" on storage.objects;
create policy "kapagi organizator gorur" on storage.objects
  for select to authenticated
  using (bucket_id = 'blog-covers' and private.can_edit_blog_cover(name));

drop policy if exists "kapagi organizator yukler" on storage.objects;
create policy "kapagi organizator yukler" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'blog-covers' and private.can_add_blog_cover(name));

drop policy if exists "kapagi organizator siler" on storage.objects;
create policy "kapagi organizator siler" on storage.objects
  for delete to authenticated
  using (bucket_id = 'blog-covers' and private.can_edit_blog_cover(name));

create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Oturum gerekli';
  end if;
  begin
    update storage.objects set owner = null, owner_id = null
    where bucket_id = 'blog-covers' and owner_id = auth.uid()::text;
  exception when undefined_column or insufficient_privilege then
    null;
  end;
  delete from auth.users where id = auth.uid();
end;
$$;

alter table public.notifications
  add column if not exists blog_post_id uuid references public.blog_posts(id) on delete cascade;
create index if not exists notifications_blog_idx on public.notifications (blog_post_id);

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in (
    'comment', 'like', 'follow', 'event_post', 'announcement', 'report', 'message', 'organizer',
    'speaker', 'question', 'blog_comment'
  ));
create unique index if not exists notifications_blog_comment_idx
  on public.notifications (user_id, blog_post_id) where kind = 'blog_comment';

create or replace function public.notify_comment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.blog_post_id is null then
    insert into public.notifications (user_id, actor_id, kind, post_id, comment_id)
    select p.author_id, new.author_id, 'comment', p.id, new.id
    from public.posts p
    where p.id = new.post_id and p.author_id <> new.author_id;
    return null;
  end if;

  insert into public.notifications (user_id, actor_id, kind, blog_post_id)
  select b.created_by, new.author_id, 'blog_comment', b.id
  from public.blog_posts b
  join public.community_members m
    on m.community_id = b.community_id and m.user_id = b.created_by and m.role = 'organizer'
  where b.id = new.blog_post_id and b.created_by <> new.author_id
    and not exists (
      select 1 from public.blocks x
      where (x.blocker_id = b.created_by and x.blocked_id = new.author_id)
         or (x.blocker_id = new.author_id and x.blocked_id = b.created_by)
    )
  on conflict (user_id, blog_post_id) where kind = 'blog_comment'
  do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;
  return null;
end;
$$;

create or replace view public.notification_rows with (security_invoker = true) as
select
  n.id,
  n.kind,
  n.created_at,
  n.read_at is not null as is_read,
  n.actor_id,
  a.username,
  a.display_name,
  a.avatar_url,
  n.post_id,
  n.event_id,
  e.title as event_title,
  left(coalesce(c.content, p.content, s.title, b.title), 140) as excerpt,
  n.session_id,
  n.blog_post_id
from public.notifications n
join public.profiles a on a.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.events e on e.id = n.event_id
left join public.event_sessions s on s.id = n.session_id
left join public.blog_posts b on b.id = n.blog_post_id
where case
  when n.kind in ('follow', 'report', 'message', 'organizer') then true
  when n.kind = 'event_post'   then public.can_enter_event(n.event_id)
  when n.kind = 'comment'      then p.id is not null and c.id is not null
  when n.kind = 'speaker'      then s.id is not null
  when n.kind = 'question'     then s.id is not null and public.can_enter_event(s.event_id)
  when n.kind = 'blog_comment' then b.published_at is not null
  else p.id is not null
end;

alter table public.reports
  add column if not exists blog_post_id uuid references public.blog_posts(id) on delete set null;

create or replace function public.report_content(
  p_kind      text,
  p_target_id uuid,
  p_reason    text,
  p_note      text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_author uuid;
  v_event  uuid;
  v_post   uuid;
  v_blog   uuid;
  v_text   text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  if p_kind = 'post' then
    select p.author_id, p.event_id, p.id, concat_ws(E'\n', p.content, p.code_snippet)
    into v_author, v_event, v_post, v_text
    from public.posts p where p.id = p_target_id;
  elsif p_kind = 'comment' then
    select c.author_id, p.event_id, p.id, c.blog_post_id, c.content
    into v_author, v_event, v_post, v_blog, v_text
    from public.comments c left join public.posts p on p.id = c.post_id
    where c.id = p_target_id
      and (c.blog_post_id is null or private.is_blog_open(c.blog_post_id));
  elsif p_kind = 'question' then
    select q.author_id, q.event_id, q.content
    into v_author, v_event, v_text
    from public.session_questions q where q.id = p_target_id;
  elsif p_kind = 'message' then
    select m.sender_id, m.content
    into v_author, v_text
    from public.messages m where m.id = p_target_id and m.recipient_id = v_user;
  elsif p_kind = 'user' then
    select p.id, concat_ws(E'\n', p.display_name, p.headline, p.bio)
    into v_author, v_text
    from public.profiles p where p.id = p_target_id;
  end if;

  if v_author is null or (v_event is not null and not public.can_enter_event(v_event)) then
    raise exception 'Icerik bulunamadi';
  end if;
  if v_author = v_user then
    raise exception 'Kendini sikayet edemezsin';
  end if;
  if (
    select count(*) from public.reports r
    where r.reporter_id = v_user and r.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'Bugunluk sikayet siniri doldu';
  end if;

  insert into public.reports
    (reporter_id, target_kind, target_id, reported_user_id, event_id, post_id, blog_post_id,
     reason, note, snapshot)
  values
    (v_user, p_kind, p_target_id, v_author, v_event, v_post, v_blog, p_reason,
     nullif(trim(p_note), ''), left(v_text, 2000))
  on conflict do nothing;

  if found then
    insert into public.notifications (user_id, actor_id, kind)
    select distinct m.user_id, v_author, 'report'
    from public.community_members m
    join public.communities c on c.id = m.community_id
    where m.role = 'organizer'
      and m.user_id not in (v_author, v_user)
      and case
        when v_event is null then c.moderates_general
        else c.id = (select e.community_id from public.events e where e.id = v_event)
      end
    on conflict (user_id, actor_id) where kind = 'report'
    do update set created_at = now(), read_at = null;
  end if;
end;
$$;

drop function if exists public.get_open_reports();
create function public.get_open_reports()
returns table (
  target_kind    text,
  target_id      uuid,
  post_id        uuid,
  user_id        uuid,
  username       text,
  display_name   text,
  avatar_url     text,
  event_title    text,
  report_count   bigint,
  reasons        text[],
  notes          text[],
  snapshot       text,
  last_report_at timestamptz,
  can_suspend    boolean,
  photos         jsonb,
  blog_post_id   uuid
)
language sql stable security definer set search_path = ''
as $$
  select
    r.target_kind,
    r.target_id,
    max(r.post_id::text)::uuid,
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    max(e.title),
    count(*),
    array_agg(distinct r.reason),
    coalesce(array_agg(r.note) filter (where r.note is not null), '{}'),
    max(r.snapshot),
    max(r.created_at),
    private.moderates_general() and not private.is_any_organizer(p.id),
    (
      select coalesce(jsonb_agg(
        jsonb_build_object('path', ph.path, 'width', ph.width, 'height', ph.height)
        order by ph.position
      ), '[]')
      from public.post_photos ph
      where r.target_kind = 'post' and ph.post_id = r.target_id
    ),
    max(r.blog_post_id::text)::uuid
  from public.reports r
  join public.profiles p on p.id = r.reported_user_id
  left join public.events e on e.id = r.event_id
  where r.resolved_at is null
    and r.reported_user_id <> auth.uid()
    and private.can_moderate(r.event_id)
  group by r.target_kind, r.target_id, p.id
  order by max(r.created_at) desc
  limit 100;
$$;

revoke all on public.blog_posts, public.blog_likes, public.blog_saves from anon, authenticated;
grant select on public.blog_posts to authenticated;
grant select, delete on public.blog_likes, public.blog_saves to authenticated;
grant insert (user_id, blog_post_id) on public.blog_likes, public.blog_saves to authenticated;
grant insert (blog_post_id) on public.comments to authenticated;

revoke execute on function
  private.is_blog_open(uuid), private.can_manage_blog_post(uuid), private.blog_summary(text),
  private.can_edit_blog_cover(text), private.can_add_blog_cover(text)
from public;
grant execute on function
  private.is_blog_open(uuid), private.can_manage_blog_post(uuid),
  private.can_edit_blog_cover(text), private.can_add_blog_cover(text)
to authenticated;

revoke execute on function
  public.get_blog_posts(uuid, text, int, timestamptz), public.is_blog_cover_open(text),
  public.save_blog_post(uuid, uuid, text, text, jsonb, boolean, timestamptz),
  public.delete_blog_post(uuid), public.get_open_reports()
from public, anon;
grant execute on function
  public.save_blog_post(uuid, uuid, text, text, jsonb, boolean, timestamptz),
  public.delete_blog_post(uuid), public.get_open_reports()
to authenticated;
grant execute on function
  public.get_blog_posts(uuid, text, int, timestamptz), public.is_blog_cover_open(text)
to anon, authenticated;

-- 015_review.sql
update public.posts set code_language = left(code_language, 40)
where char_length(code_language) > 40;
update public.profiles set avatar_url = null where char_length(avatar_url) > 500;
update public.profiles set github_username = null where char_length(github_username) > 39;

alter table public.posts drop constraint if exists kod_dili_kisa;
alter table public.posts add constraint kod_dili_kisa check (char_length(code_language) <= 40);
alter table public.profiles drop constraint if exists foto_adresi_kisa;
alter table public.profiles add constraint foto_adresi_kisa check (char_length(avatar_url) <= 500);
alter table public.profiles drop constraint if exists github_adi_kisa;
alter table public.profiles add constraint github_adi_kisa check (char_length(github_username) <= 39);

create table if not exists private.write_log (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists write_log_idx on private.write_log (user_id, kind, created_at);

create or replace function private.too_fast(p_kind text, p_limit int, p_window interval)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('write:' || p_kind || ':' || v_user::text, 0)
  );
  delete from private.write_log w
  where w.user_id = v_user and w.created_at < clock_timestamp() - interval '1 day';

  if (
    select count(*) from private.write_log w
    where w.user_id = v_user and w.kind = p_kind
      and w.created_at > clock_timestamp() - p_window
  ) >= p_limit then
    return true;
  end if;
  insert into private.write_log (user_id, kind) values (v_user, p_kind);
  return false;
end;
$$;

create or replace function private.limit_writes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null
     and private.too_fast(tg_table_name, tg_argv[0]::int, interval '1 minute') then
    raise exception 'too_fast';
  end if;
  return new;
end;
$$;

drop trigger if exists limit_writes on public.posts;
create trigger limit_writes before insert on public.posts
  for each row execute function private.limit_writes('10');
drop trigger if exists limit_writes on public.comments;
create trigger limit_writes before insert on public.comments
  for each row execute function private.limit_writes('20');

create or replace function public.send_message(p_user_id uuid, p_content text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_id    uuid := private.conversation_id(v_user, p_user_id);
  v_state text := private.message_state(p_user_id);
  v_now   timestamptz;
begin
  if v_state <> 'ok' then
    return v_state;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('send_message:' || v_user::text, 0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('conversation:' || v_id::text, 0)
  );
  v_now := clock_timestamp();

  if private.too_fast('message', 30, interval '1 minute') then
    return 'too_fast';
  end if;

  if not exists (
    select 1 from public.conversations c where c.user_id = v_user and c.other_id = p_user_id
  ) and (
    select count(*) from public.conversations c
    where c.user_id = v_user and c.started_by_me and c.created_at > v_now - interval '1 day'
  ) >= 30 then
    return 'too_many_new';
  end if;

  insert into public.messages (conversation_id, sender_id, recipient_id, content, created_at)
  values (v_id, v_user, p_user_id, p_content, v_now);

  insert into public.conversations
    (user_id, other_id, conversation_id, started_by_me, last_message_at, read_at)
  values
    (v_user, p_user_id, v_id, true, v_now, v_now),
    (p_user_id, v_user, v_id, false, v_now, null)
  on conflict (user_id, other_id) do update set
    last_message_at = excluded.last_message_at,
    read_at = coalesce(excluded.read_at, public.conversations.read_at);

  insert into public.notifications (user_id, actor_id, kind)
  values (p_user_id, v_user, 'message')
  on conflict (user_id, actor_id) where kind = 'message'
  do update set created_at = now(), read_at = null;

  return 'sent';
end;
$$;

create or replace function public.ask_question(p_session_id uuid, p_content text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_event uuid;
begin
  select s.event_id into v_event from public.event_sessions s where s.id = p_session_id;
  if v_user is null or v_event is null or not public.can_enter_event(v_event) then
    raise exception 'Oturum bulunamadi';
  end if;
  if private.is_suspended() then
    return 'suspended';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ask_question:' || v_user::text, 0)
  );
  if (
    select count(*) from public.session_questions q
    where q.session_id = p_session_id and q.author_id = v_user
  ) >= 10 then
    return 'too_many';
  end if;
  if private.too_fast('question', 5, interval '1 minute') then
    return 'too_fast';
  end if;

  insert into public.session_questions (session_id, event_id, author_id, content)
  values (p_session_id, v_event, v_user, trim(p_content));

  insert into public.notifications (user_id, actor_id, kind, event_id, session_id)
  select sp.user_id, v_user, 'question', v_event, p_session_id
  from public.session_speakers sp
  where sp.session_id = p_session_id and sp.user_id <> v_user
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = sp.user_id and b.blocked_id = v_user)
         or (b.blocker_id = v_user and b.blocked_id = sp.user_id)
    )
  on conflict (user_id, session_id) where kind = 'question'
  do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;

  return 'asked';
end;
$$;

create or replace function public.report_content(
  p_kind      text,
  p_target_id uuid,
  p_reason    text,
  p_note      text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_author uuid;
  v_event  uuid;
  v_post   uuid;
  v_blog   uuid;
  v_text   text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  if p_kind = 'post' then
    select p.author_id, p.event_id, p.id, concat_ws(E'\n', p.content, p.code_snippet)
    into v_author, v_event, v_post, v_text
    from public.posts p where p.id = p_target_id;
  elsif p_kind = 'comment' then
    select c.author_id, p.event_id, p.id, c.blog_post_id, c.content
    into v_author, v_event, v_post, v_blog, v_text
    from public.comments c left join public.posts p on p.id = c.post_id
    where c.id = p_target_id
      and (c.blog_post_id is null or private.is_blog_open(c.blog_post_id));
  elsif p_kind = 'question' then
    select q.author_id, q.event_id, q.content
    into v_author, v_event, v_text
    from public.session_questions q where q.id = p_target_id;
  elsif p_kind = 'message' then
    select m.sender_id, m.content
    into v_author, v_text
    from public.messages m where m.id = p_target_id and m.recipient_id = v_user;
  elsif p_kind = 'user' then
    select p.id, concat_ws(E'\n', p.display_name, p.headline, p.bio)
    into v_author, v_text
    from public.profiles p where p.id = p_target_id;
  end if;

  if v_author is null or (v_event is not null and not public.can_enter_event(v_event)) then
    raise exception 'Icerik bulunamadi';
  end if;
  if v_author = v_user then
    raise exception 'Kendini sikayet edemezsin';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('report:' || v_user::text, 0)
  );
  if (
    select count(*) from public.reports r
    where r.reporter_id = v_user and r.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'Bugunluk sikayet siniri doldu';
  end if;

  insert into public.reports
    (reporter_id, target_kind, target_id, reported_user_id, event_id, post_id, blog_post_id,
     reason, note, snapshot)
  values
    (v_user, p_kind, p_target_id, v_author, v_event, v_post, v_blog, p_reason,
     nullif(trim(p_note), ''), left(v_text, 2000))
  on conflict do nothing;

  if found then
    insert into public.notifications (user_id, actor_id, kind)
    select distinct m.user_id, v_author, 'report'
    from public.community_members m
    join public.communities c on c.id = m.community_id
    where m.role = 'organizer'
      and m.user_id not in (v_author, v_user)
      and case
        when v_event is null then c.moderates_general
        else c.id = (select e.community_id from public.events e where e.id = v_event)
      end
    on conflict (user_id, actor_id) where kind = 'report'
    do update set created_at = now(), read_at = null;
  end if;
end;
$$;

create or replace function public.notify_event_post()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.event_id is null then
    return null;
  end if;

  if new.is_announcement then
    insert into public.notifications (user_id, actor_id, kind, post_id, event_id)
    select r.user_id, new.author_id, 'announcement', new.id, new.event_id
    from public.event_people(new.event_id) r
    where r.user_id <> new.author_id
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = r.user_id and b.blocked_id = new.author_id)
           or (b.blocker_id = new.author_id and b.blocked_id = r.user_id)
      )
    on conflict do nothing;
  elsif tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind, event_id)
    select r.user_id, new.author_id, 'event_post', new.event_id
    from public.event_people(new.event_id) r
    where r.user_id <> new.author_id
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = r.user_id and b.blocked_id = new.author_id)
           or (b.blocker_id = new.author_id and b.blocked_id = r.user_id)
      )
      and not exists (
        select 1 from public.notifications n
        where n.user_id = r.user_id and n.event_id = new.event_id and n.kind = 'event_post'
          and n.read_at is null and n.created_at > now() - interval '1 minute'
      )
    on conflict (user_id, event_id) where kind = 'event_post'
    do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;
  end if;
  return null;
end;
$$;

create or replace function private.lock_attendee(p_event_id uuid, p_user_id uuid)
returns void
language sql set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('attendee:' || p_event_id::text || p_user_id::text, 0)
  );
$$;

create or replace function private.refuse_removed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_attendee(new.event_id, new.user_id);
  if exists (
    select 1 from public.event_removals r
    where r.event_id = new.event_id and r.user_id = new.user_id
  ) then
    raise exception 'Bu etkinlikten cikarildin';
  end if;
  return new;
end;
$$;

create or replace function public.remove_attendee(p_event_id uuid, p_user_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_manage_event(p_event_id) then
    raise exception 'Bu etkinligi yonetme yetkin yok';
  end if;
  if exists (
    select 1
    from public.community_members m
    join public.events e on e.community_id = m.community_id
    where e.id = p_event_id and m.user_id = p_user_id and m.role = 'organizer'
  ) then
    return 'organizer';
  end if;

  perform private.lock_attendee(p_event_id, p_user_id);
  insert into public.event_removals (event_id, user_id)
  values (p_event_id, p_user_id)
  on conflict do nothing;

  delete from public.session_speakers sp
  using public.event_sessions s
  where s.id = sp.session_id and s.event_id = p_event_id and sp.user_id = p_user_id;

  delete from public.event_attendees a
  where a.event_id = p_event_id and a.user_id = p_user_id;
  return 'done';
end;
$$;

create or replace function public.join_by_code(p_code text)
returns table (status text, event_id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user  uuid := auth.uid();
  v_event uuid;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('join_event:' || v_user::text, 0)
  );
  delete from public.event_code_attempts t
  where t.user_id = v_user and t.created_at < now() - interval '1 day';

  if (
    select count(*) from public.event_code_attempts t
    where t.user_id = v_user and t.created_at > now() - interval '15 minutes'
  ) >= 10 then
    return query select 'too_many'::text, null::uuid;
    return;
  end if;

  select e.id into v_event
  from public.event_codes ec
  join public.events e on e.id = ec.event_id
  join public.communities c on c.id = e.community_id
  where c.is_visible and upper(trim(ec.code)) = upper(trim(coalesce(p_code, '')))
  order by abs(extract(epoch from e.starts_at - now()))
  limit 1;

  if v_event is null then
    insert into public.event_code_attempts (user_id) values (v_user);
    return query select 'wrong_code'::text, null::uuid;
    return;
  end if;

  if exists (
    select 1 from public.event_removals r where r.event_id = v_event and r.user_id = v_user
  ) then
    return query select 'removed'::text, null::uuid;
    return;
  end if;

  insert into public.event_attendees (event_id, user_id)
  values (v_event, v_user)
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  select e.community_id, v_user from public.events e where e.id = v_event
  on conflict do nothing;

  return query select 'joined'::text, v_event;
end;
$$;

create or replace function public.my_event_content(p_event_id uuid, p_delete boolean default false)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_count bigint;
begin
  select
    (select count(*) from public.posts p where p.event_id = p_event_id and p.author_id = v_user)
    + (
      select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.event_id = p_event_id and c.author_id = v_user and p.author_id <> v_user
    )
    + (
      select count(*) from public.session_questions q
      where q.event_id = p_event_id and q.author_id = v_user
    )
  into v_count;

  if p_delete then
    delete from public.comments c using public.posts p
    where p.id = c.post_id and p.event_id = p_event_id and c.author_id = v_user;
    delete from public.posts p where p.event_id = p_event_id and p.author_id = v_user;
    delete from public.session_questions q
    where q.event_id = p_event_id and q.author_id = v_user;
  end if;
  return v_count;
end;
$$;

alter table public.community_members add column if not exists organizer_since timestamptz;
update public.community_members set organizer_since = created_at
where role = 'organizer' and organizer_since is null;

create or replace function private.stamp_organizer()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.role <> 'organizer' then
    new.organizer_since := null;
  elsif tg_op = 'INSERT' or old.role <> 'organizer' then
    new.organizer_since := now();
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_organizer on public.community_members;
create trigger stamp_organizer before insert or update of role on public.community_members
  for each row execute function private.stamp_organizer();

create or replace function private.pass_ownership()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.community_members m
  set is_owner = true
  where m.community_id = old.community_id
    and m.user_id = (
      select f.user_id from public.community_members f
      where f.community_id = old.community_id and f.role = 'organizer'
      order by f.organizer_since, f.created_at, f.user_id
      limit 1
    )
    and not exists (
      select 1 from public.community_members o
      where o.community_id = old.community_id and o.is_owner
    );
  return null;
end;
$$;

create or replace function public.set_organizer(
  p_community_id uuid,
  p_user_id      uuid,
  p_on           boolean
)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if p_on is null then
    raise exception 'Gecersiz islem';
  end if;
  if not private.is_owner(p_community_id) then
    raise exception 'Organizatorleri yalnizca topluluk sorumlusu degistirebilir';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Kendi yetkini degistiremezsin';
  end if;

  if p_on then
    if exists (select 1 from public.suspensions s where s.user_id = p_user_id) then
      return 'suspended';
    end if;

    insert into public.community_members (community_id, user_id, role)
    values (p_community_id, p_user_id, 'organizer')
    on conflict (community_id, user_id) do update set role = 'organizer';

    insert into public.notifications (user_id, actor_id, kind)
    values (p_user_id, auth.uid(), 'organizer')
    on conflict (user_id, actor_id) where kind = 'organizer'
    do update set created_at = now(), read_at = null;
  else
    update public.community_members m
    set role = 'member'
    where m.community_id = p_community_id and m.user_id = p_user_id;

    delete from public.notifications n
    where n.user_id = p_user_id
      and n.kind in ('organizer', 'report')
      and not private.is_any_organizer(p_user_id);
  end if;
  return 'done';
end;
$$;

create or replace function public.save_session(
  p_session_id  uuid,
  p_event_id    uuid,
  p_title       text,
  p_description text,
  p_starts_at   timestamptz,
  p_ends_at     timestamptz,
  p_speakers    jsonb default '[]'
)
returns table (status text, session_id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user    uuid := auth.uid();
  v_id      uuid := coalesce(p_session_id, gen_random_uuid());
  v_members uuid[];
  v_new     uuid[];
begin
  if not public.can_manage_event(p_event_id) then
    raise exception 'Bu etkinligi yonetme yetkin yok';
  end if;
  if coalesce(jsonb_typeof(p_speakers), '') <> 'array' or jsonb_array_length(p_speakers) > 10 then
    raise exception 'En cok 10 konusmaci';
  end if;

  select coalesce(array_agg((x.value ->> 'user_id')::uuid), '{}') into v_members
  from jsonb_array_elements(p_speakers) x
  where x.value ->> 'user_id' is not null;

  if exists (
    select 1 from public.event_removals r
    where r.event_id = p_event_id and r.user_id = any (v_members)
  ) then
    return query select 'removed_member'::text, null::uuid;
    return;
  end if;

  if p_session_id is null then
    if (
      select count(*) from public.event_sessions s where s.event_id = p_event_id
    ) >= 100 then
      raise exception 'Bir etkinlikte en cok 100 oturum olabilir';
    end if;
    insert into public.event_sessions (id, event_id, title, description, starts_at, ends_at)
    values (v_id, p_event_id, trim(p_title), nullif(trim(p_description), ''), p_starts_at, p_ends_at);
  else
    update public.event_sessions s
    set title = trim(p_title), description = nullif(trim(p_description), ''),
        starts_at = p_starts_at, ends_at = p_ends_at
    where s.id = p_session_id and s.event_id = p_event_id;
    if not found then
      raise exception 'Oturum bulunamadi';
    end if;
  end if;

  if (select count(distinct m) from unnest(v_members) m) <> cardinality(v_members) then
    raise exception 'Ayni uye iki kez eklenemez';
  end if;

  select coalesce(array_agg(m), '{}') into v_new
  from unnest(v_members) m
  where not exists (
    select 1 from public.session_speakers sp where sp.session_id = v_id and sp.user_id = m
  );
  if exists (
    select 1 from unnest(v_new) m
    where m in (select private.hidden_user_ids())
      or not exists (select 1 from public.profiles p where p.id = m)
  ) then
    raise exception 'Uye bulunamadi';
  end if;

  delete from public.session_speakers sp
  where sp.session_id = v_id
    and (
      sp.user_id is null
      or (sp.user_id <> all (v_members) and sp.user_id not in (select private.hidden_user_ids()))
    );

  insert into public.session_speakers (session_id, user_id, name, position)
  select v_id, (x.value ->> 'user_id')::uuid,
         case when x.value ->> 'user_id' is null then trim(x.value ->> 'name') end,
         x.ordinality - 1
  from jsonb_array_elements(p_speakers) with ordinality x
  on conflict (session_id, user_id) do update set position = excluded.position;

  insert into public.event_attendees (event_id, user_id)
  select p_event_id, m from unnest(v_new) m
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  select e.community_id, m
  from public.events e cross join unnest(v_new) m
  where e.id = p_event_id
  on conflict do nothing;

  insert into public.notifications (user_id, actor_id, kind, event_id, session_id)
  select m, v_user, 'speaker', p_event_id, v_id
  from unnest(v_new) m
  where m <> v_user
  on conflict do nothing;

  return query select 'saved'::text, v_id;
end;
$$;

drop policy if exists "kendi avatarini yukle" on storage.objects;
create policy "kendi avatarini yukle" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not private.is_suspended()
    and (
      select count(*) from storage.objects mine
      where mine.bucket_id = 'avatars'
        and (storage.foldername(mine.name))[1] = auth.uid()::text
    ) < 10
  );

drop policy if exists "kendi gonderisine fotograf ekle" on public.post_photos;
create policy "kendi gonderisine fotograf ekle" on public.post_photos
  for insert with check (
    split_part(path, '/', 1) = auth.uid()::text
    and not private.is_suspended()
    and exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
  );

alter table public.post_photos
  add column if not exists community_id uuid references public.communities(id) on delete set null;
alter table public.photo_trash
  add column if not exists community_id uuid references public.communities(id) on delete set null;
update public.post_photos ph set community_id = e.community_id
from public.posts p join public.events e on e.id = p.event_id
where p.id = ph.post_id and ph.community_id is null;

create or replace function private.stamp_photo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.community_id := (
    select e.community_id
    from public.posts p join public.events e on e.id = p.event_id
    where p.id = new.post_id
  );
  return new;
end;
$$;

drop trigger if exists stamp_photo on public.post_photos;
create trigger stamp_photo before insert on public.post_photos
  for each row execute function private.stamp_photo();

create or replace function private.trash_photo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.photo_trash (path, community_id)
  values (old.path, old.community_id)
  on conflict do nothing;
  return null;
end;
$$;

create or replace function private.can_clean_photo(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
      select 1 from public.photo_trash t
      where t.path = p_path
        and case
          when split_part(p_path, '/', 1) = auth.uid()::text then true
          when t.community_id is null then private.moderates_general()
          else public.is_organizer(t.community_id)
        end
    )
    and not exists (select 1 from public.post_photos ph where ph.path = p_path);
$$;

create or replace function private.hide_cover_owner()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update storage.objects set owner = null, owner_id = null
  where bucket_id = 'blog-covers' and name = new.cover_path;
  return null;
exception when undefined_column or insufficient_privilege then
  return null;
end;
$$;

drop trigger if exists hide_cover_owner on public.blog_posts;
create trigger hide_cover_owner after insert or update of cover_path on public.blog_posts
  for each row when (new.cover_path is not null)
  execute function private.hide_cover_owner();

revoke all on private.write_log from anon, authenticated;
revoke execute on function
  private.too_fast(text, int, interval), private.limit_writes(),
  private.lock_attendee(uuid, uuid), private.stamp_organizer(), private.stamp_photo(),
  private.hide_cover_owner()
from public;
revoke execute on function public.my_event_content(uuid, boolean) from public, anon;
grant execute on function public.my_event_content(uuid, boolean) to authenticated;

-- 016_feedback_listings.sql
create table if not exists public.event_feedback (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  rating     int not null check (rating between 1 and 5),
  comment    text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index if not exists event_feedback_user_idx on public.event_feedback (user_id);

alter table public.event_feedback enable row level security;

drop policy if exists "kendi degerlendirmesini gor" on public.event_feedback;
create policy "kendi degerlendirmesini gor" on public.event_feedback
  for select using (user_id = auth.uid());
drop policy if exists "kendi degerlendirmesini sil" on public.event_feedback;
create policy "kendi degerlendirmesini sil" on public.event_feedback
  for delete using (user_id = auth.uid());

create or replace function public.save_event_feedback(
  p_event_id uuid,
  p_rating   int,
  p_comment  text default null
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if not exists (
    select 1 from public.event_attendees a where a.event_id = p_event_id and a.user_id = v_user
  ) or public.can_manage_event(p_event_id) then
    return 'not_attendee';
  end if;
  if not exists (
    select 1 from public.events e where e.id = p_event_id and e.starts_at <= now()
  ) then
    return 'not_started';
  end if;
  if private.is_suspended() then
    return 'suspended';
  end if;

  insert into public.event_feedback (event_id, user_id, rating, comment)
  values (p_event_id, v_user, p_rating, nullif(trim(p_comment), ''))
  on conflict (event_id, user_id)
  do update set rating = excluded.rating, comment = excluded.comment;
  return 'saved';
end;
$$;

create or replace function public.get_event_feedback(p_event_id uuid)
returns table (total bigint, average numeric, ratings bigint[], comments jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_total bigint;
begin
  if not public.can_manage_event(p_event_id) then
    raise exception 'Sonuclari yalnizca organizatorler gorur';
  end if;
  select count(*) into v_total from public.event_feedback f where f.event_id = p_event_id;
  if v_total < 3 then
    return query select v_total, null::numeric, null::bigint[], '[]'::jsonb;
    return;
  end if;

  return query
  select
    v_total,
    (select round(avg(f.rating), 1) from public.event_feedback f where f.event_id = p_event_id),
    array(
      select (
        select count(*) from public.event_feedback f
        where f.event_id = p_event_id and f.rating = star
      )
      from generate_series(1, 5) star order by star
    ),
    (
      select coalesce(
        jsonb_agg(jsonb_build_object('id', f.id, 'rating', f.rating, 'comment', f.comment)
          order by f.id),
        '[]'
      )
      from public.event_feedback f
      where f.event_id = p_event_id and f.comment is not null
    );
end;
$$;

create or replace function public.remove_feedback_comment(p_feedback_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.event_feedback f
  set comment = null
  where f.id = p_feedback_id and public.can_manage_event(f.event_id);
  if not found then
    raise exception 'Yorum bulunamadi';
  end if;
end;
$$;

create or replace function public.my_event_content(p_event_id uuid, p_delete boolean default false)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_count bigint;
begin
  select
    (select count(*) from public.posts p where p.event_id = p_event_id and p.author_id = v_user)
    + (
      select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.event_id = p_event_id and c.author_id = v_user and p.author_id <> v_user
    )
    + (
      select count(*) from public.session_questions q
      where q.event_id = p_event_id and q.author_id = v_user
    )
    + (
      select count(*) from public.event_feedback f
      where f.event_id = p_event_id and f.user_id = v_user
    )
  into v_count;

  if p_delete then
    delete from public.comments c using public.posts p
    where p.id = c.post_id and p.event_id = p_event_id and c.author_id = v_user;
    delete from public.posts p where p.event_id = p_event_id and p.author_id = v_user;
    delete from public.session_questions q
    where q.event_id = p_event_id and q.author_id = v_user;
    delete from public.event_feedback f where f.event_id = p_event_id and f.user_id = v_user;
  end if;
  return v_count;
end;
$$;

create table if not exists public.listings (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null references public.profiles(id) on delete cascade,
  kind       text not null
    check (kind in ('job_offer', 'job_seek', 'internship_offer', 'internship_seek', 'project')),
  title      text not null check (char_length(title) between 5 and 120),
  body       text not null check (char_length(body) between 20 and 3000),
  place      text check (char_length(place) <= 80),
  skills     text[] not null default '{}' check (public.valid_skills(skills)),
  url        text check (url ~* '^https?://[^\s]+$' and char_length(url) <= 500),
  created_at timestamptz not null default now(),
  edited_at  timestamptz,
  open_until timestamptz not null default now() + interval '30 days'
);
create index if not exists listings_created_idx on public.listings (created_at desc);
create index if not exists listings_author_idx on public.listings (author_id);

alter table public.listings enable row level security;
revoke all on public.listings from anon, authenticated;

create or replace function public.get_listings(
  p_id     uuid default null,
  p_group  text default null,
  p_query  text default null,
  p_mine   boolean default false,
  p_limit  int default 20,
  p_before timestamptz default null
)
returns table (
  id           uuid,
  author_id    uuid,
  username     text,
  display_name text,
  avatar_url   text,
  headline     text,
  kind         text,
  title        text,
  body         text,
  place        text,
  skills       text[],
  url          text,
  created_at   timestamptz,
  edited_at    timestamptz,
  open_until   timestamptz,
  is_open      boolean
)
language sql stable security definer set search_path = ''
as $$
  select
    l.id, l.author_id, p.username, p.display_name, p.avatar_url, p.headline, l.kind, l.title,
    l.body, l.place, l.skills, l.url, l.created_at, l.edited_at, l.open_until,
    l.open_until > now()
  from public.listings l
  join public.profiles p on p.id = l.author_id
  where auth.uid() is not null
    and (
      l.author_id = auth.uid()
      or (
        not coalesce(p_mine, false)
        and l.open_until > now()
        and not exists (select 1 from public.suspensions s where s.user_id = l.author_id)
        and l.author_id <> all (array(select private.hidden_user_ids()))
      )
    )
    and (p_id is not null or coalesce(p_mine, false) or l.open_until > now())
    and (p_id is null or l.id = p_id)
    and (p_group is null or split_part(l.kind, '_', 1) = p_group)
    and (p_before is null or l.created_at < p_before)
    and (
      coalesce(p_query, '') = ''
      or l.title ilike public.like_pattern(p_query)
      or l.body ilike public.like_pattern(p_query)
      or l.place ilike public.like_pattern(p_query)
      or array_to_string(l.skills, ' ') ilike public.like_pattern(p_query)
    )
  order by l.created_at desc
  limit least(p_limit, 50);
$$;

create or replace function public.save_listing(
  p_id     uuid,
  p_kind   text,
  p_title  text,
  p_body   text,
  p_place  text,
  p_skills text[],
  p_url    text
)
returns table (status text, id uuid)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_id   uuid;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;
  if private.is_suspended() then
    return query select 'suspended'::text, null::uuid;
    return;
  end if;

  if p_id is not null then
    update public.listings l
    set kind = p_kind, title = trim(p_title), body = trim(p_body),
        place = nullif(trim(p_place), ''), skills = coalesce(p_skills, '{}'),
        url = nullif(trim(p_url), ''), edited_at = now()
    where l.id = p_id and l.author_id = v_user
    returning l.id into v_id;
    if v_id is null then
      raise exception 'Ilan bulunamadi';
    end if;
    return query select 'saved'::text, v_id;
    return;
  end if;

  perform private.lock_listings(v_user);
  if private.open_listing_count(v_user) >= 5 then
    return query select 'too_many'::text, null::uuid;
    return;
  end if;
  if private.too_fast('listing', 10, interval '1 day') then
    return query select 'too_fast'::text, null::uuid;
    return;
  end if;

  insert into public.listings (author_id, kind, title, body, place, skills, url)
  values (v_user, p_kind, trim(p_title), trim(p_body), nullif(trim(p_place), ''),
          coalesce(p_skills, '{}'), nullif(trim(p_url), ''))
  returning listings.id into v_id;
  return query select 'saved'::text, v_id;
end;
$$;

create or replace function private.open_listing_count(p_user_id uuid)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select count(*) from public.listings l
  where l.author_id = p_user_id and l.open_until > now();
$$;

create or replace function private.lock_listings(p_user_id uuid)
returns void
language sql set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('listing:' || p_user_id::text, 0)
  );
$$;

create or replace function public.set_listing_open(p_id uuid, p_open boolean)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_is_open boolean;
begin
  if p_open is null then
    raise exception 'Gecersiz islem';
  end if;
  perform private.lock_listings(v_user);
  select l.open_until > now() into v_is_open
  from public.listings l where l.id = p_id and l.author_id = v_user;
  if v_is_open is null then
    raise exception 'Ilan bulunamadi';
  end if;

  if p_open then
    if private.is_suspended() then
      return 'suspended';
    end if;
    if not v_is_open and private.open_listing_count(v_user) >= 5 then
      return 'too_many';
    end if;
  end if;
  update public.listings l
  set open_until = case when p_open then now() + interval '30 days' else now() end
  where l.id = p_id;
  return 'done';
end;
$$;

create or replace function public.delete_listing(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.listings l where l.id = p_id and l.author_id = auth.uid();
  if not found then
    raise exception 'Ilan bulunamadi';
  end if;
end;
$$;

create table if not exists private.listing_ties (
  low  uuid not null references public.profiles(id) on delete cascade,
  high uuid not null references public.profiles(id) on delete cascade,
  primary key (low, high)
);
create index if not exists listing_ties_high_idx on private.listing_ties (high);

create or replace function private.has_open_listing(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.open_listing_count(p_user_id) > 0
    and not exists (select 1 from public.suspensions s where s.user_id = p_user_id);
$$;

create or replace function private.can_meet(p_one uuid, p_two uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.event_attendees a
    join public.event_attendees b on b.event_id = a.event_id
    where a.user_id = p_one and b.user_id = p_two
  ) or (
    exists (
      select 1 from public.follows f
      where f.follower_id = p_one and f.following_id = p_two
    ) and exists (
      select 1 from public.follows f
      where f.follower_id = p_two and f.following_id = p_one
    )
  ) or private.has_open_listing(p_two)
    or exists (
      select 1 from private.listing_ties t
      where t.low = least(p_one, p_two) and t.high = greatest(p_one, p_two)
    );
$$;

create or replace function private.keep_listing_tie()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.has_open_listing(new.recipient_id) then
    insert into private.listing_ties (low, high)
    values (least(new.sender_id, new.recipient_id), greatest(new.sender_id, new.recipient_id))
    on conflict do nothing;
  end if;
  return null;
end;
$$;

drop trigger if exists keep_listing_tie on public.messages;
create trigger keep_listing_tie after insert on public.messages
  for each row execute function private.keep_listing_tie();

alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check
  check (target_kind in ('post', 'comment', 'user', 'message', 'question', 'listing'));

create or replace function public.report_content(
  p_kind      text,
  p_target_id uuid,
  p_reason    text,
  p_note      text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_author uuid;
  v_event  uuid;
  v_post   uuid;
  v_blog   uuid;
  v_text   text;
begin
  if v_user is null then
    raise exception 'Oturum gerekli';
  end if;

  if p_kind = 'post' then
    select p.author_id, p.event_id, p.id, concat_ws(E'\n', p.content, p.code_snippet)
    into v_author, v_event, v_post, v_text
    from public.posts p where p.id = p_target_id;
  elsif p_kind = 'comment' then
    select c.author_id, p.event_id, p.id, c.blog_post_id, c.content
    into v_author, v_event, v_post, v_blog, v_text
    from public.comments c left join public.posts p on p.id = c.post_id
    where c.id = p_target_id
      and (c.blog_post_id is null or private.is_blog_open(c.blog_post_id));
  elsif p_kind = 'question' then
    select q.author_id, q.event_id, q.content
    into v_author, v_event, v_text
    from public.session_questions q where q.id = p_target_id;
  elsif p_kind = 'listing' then
    select l.author_id, concat_ws(E'\n', l.title, l.body, l.place, l.url)
    into v_author, v_text
    from public.listings l where l.id = p_target_id and l.open_until > now();
  elsif p_kind = 'message' then
    select m.sender_id, m.content
    into v_author, v_text
    from public.messages m where m.id = p_target_id and m.recipient_id = v_user;
  elsif p_kind = 'user' then
    select p.id, concat_ws(E'\n', p.display_name, p.headline, p.bio)
    into v_author, v_text
    from public.profiles p where p.id = p_target_id;
  end if;

  if v_author is null or (v_event is not null and not public.can_enter_event(v_event)) then
    raise exception 'Icerik bulunamadi';
  end if;
  if v_author = v_user then
    raise exception 'Kendini sikayet edemezsin';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('report:' || v_user::text, 0)
  );
  if (
    select count(*) from public.reports r
    where r.reporter_id = v_user and r.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'Bugunluk sikayet siniri doldu';
  end if;

  insert into public.reports
    (reporter_id, target_kind, target_id, reported_user_id, event_id, post_id, blog_post_id,
     reason, note, snapshot)
  values
    (v_user, p_kind, p_target_id, v_author, v_event, v_post, v_blog, p_reason,
     nullif(trim(p_note), ''), left(v_text, 2000))
  on conflict do nothing;

  if found then
    insert into public.notifications (user_id, actor_id, kind)
    select distinct m.user_id, v_author, 'report'
    from public.community_members m
    join public.communities c on c.id = m.community_id
    where m.role = 'organizer'
      and m.user_id not in (v_author, v_user)
      and case
        when v_event is null then c.moderates_general
        else c.id = (select e.community_id from public.events e where e.id = v_event)
      end
    on conflict (user_id, actor_id) where kind = 'report'
    do update set created_at = now(), read_at = null;
  end if;
end;
$$;

create or replace function public.resolve_report(p_kind text, p_target_id uuid, p_action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reported uuid;
begin
  select r.reported_user_id into v_reported
  from public.reports r
  where r.target_kind = p_kind and r.target_id = p_target_id
    and r.resolved_at is null
    and r.reported_user_id <> auth.uid()
    and private.can_moderate(r.event_id)
  limit 1;

  if v_reported is null then
    raise exception 'Bu sikayet kapanmis ya da yetkin yok';
  end if;
  if p_action not in ('dismiss', 'remove', 'suspend') or (p_action = 'remove' and p_kind = 'user') then
    raise exception 'Gecersiz islem';
  end if;

  if p_action = 'suspend' then
    if not private.moderates_general() or private.is_any_organizer(v_reported) then
      raise exception 'Bu kisinin yazmasini durduramazsin';
    end if;
    insert into public.suspensions (user_id, created_by)
    values (v_reported, auth.uid())
    on conflict do nothing;
  end if;

  if p_action <> 'dismiss' then
    if p_kind = 'post' then
      delete from public.posts p where p.id = p_target_id;
    elsif p_kind = 'comment' then
      delete from public.comments c where c.id = p_target_id;
    elsif p_kind = 'message' then
      delete from public.messages m where m.id = p_target_id;
    elsif p_kind = 'question' then
      delete from public.session_questions q where q.id = p_target_id;
    elsif p_kind = 'listing' then
      delete from public.listings l where l.id = p_target_id;
    end if;
  end if;

  update public.reports r
  set resolved_at = now(), resolved_by = auth.uid(), resolution = p_action, snapshot = null
  where r.target_kind = p_kind and r.target_id = p_target_id and r.resolved_at is null;
end;
$$;

revoke all on private.listing_ties from anon, authenticated;
revoke all on public.event_feedback from anon, authenticated;
grant select, delete on public.event_feedback to authenticated;

revoke execute on function
  private.open_listing_count(uuid), private.lock_listings(uuid), private.has_open_listing(uuid),
  private.keep_listing_tie()
from public;
revoke execute on function
  public.save_event_feedback(uuid, int, text), public.get_event_feedback(uuid),
  public.remove_feedback_comment(uuid),
  public.get_listings(uuid, text, text, boolean, int, timestamptz),
  public.save_listing(uuid, text, text, text, text, text[], text),
  public.set_listing_open(uuid, boolean), public.delete_listing(uuid)
from public, anon;
grant execute on function
  public.save_event_feedback(uuid, int, text), public.get_event_feedback(uuid),
  public.remove_feedback_comment(uuid),
  public.get_listings(uuid, text, text, boolean, int, timestamptz),
  public.save_listing(uuid, text, text, text, text, text[], text),
  public.set_listing_open(uuid, boolean), public.delete_listing(uuid)
to authenticated;
