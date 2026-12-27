-- =====================================================================
-- devfeed - veritabani semasi
-- Supabase panelinde SQL Editor'e yapistirip calistirin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- profiles: auth.users tablosunun herkese acik yuzu
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id              uuid primary key references auth.users on delete cascade,
  username        text unique not null check (char_length(username) between 3 and 30),
  display_name    text check (char_length(display_name) <= 60),
  bio             text check (char_length(bio) <= 300),
  avatar_url      text,
  github_username text,
  created_at      timestamptz not null default now()
);

-- Yeni kullanici kaydolunca profil satiri otomatik olussun.
-- Kullanici adi kayit sirasinda metadata ile gelir, gelmezse e-postadan turetilir.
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

-- ---------------------------------------------------------------------
-- posts: gonderiler. Kod parcasi istege bagli.
-- ---------------------------------------------------------------------
create table if not exists public.posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references public.profiles(id) on delete cascade,
  content       text not null check (char_length(content) between 1 and 2000),
  code_snippet  text check (char_length(code_snippet) <= 10000),
  code_language text,
  created_at    timestamptz not null default now()
);

-- Feed sorgusu "yeniden eskiye" calistigi icin bu indeks sart
create index if not exists posts_created_at_idx on public.posts (created_at desc);
create index if not exists posts_author_created_idx on public.posts (author_id, created_at desc);

-- ---------------------------------------------------------------------
-- follows: takip grafigi
-- ---------------------------------------------------------------------
create table if not exists public.follows (
  follower_id  uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  -- Kimse kendini takip edemesin
  constraint no_self_follow check (follower_id <> following_id)
);

create index if not exists follows_following_idx on public.follows (following_id);

-- ---------------------------------------------------------------------
-- likes
-- ---------------------------------------------------------------------
create table if not exists public.likes (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  post_id    uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create index if not exists likes_post_idx on public.likes (post_id);

-- ---------------------------------------------------------------------
-- comments
-- ---------------------------------------------------------------------
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  content    text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists comments_post_created_idx on public.comments (post_id, created_at);

-- =====================================================================
-- Row Level Security
-- Supabase'de istemci dogrudan veritabanina konusur; bu politikalar
-- olmadan herkes her satiri degistirebilir. Kapatmayin.
-- =====================================================================

alter table public.profiles enable row level security;
alter table public.posts    enable row level security;
alter table public.follows  enable row level security;
alter table public.likes    enable row level security;
alter table public.comments enable row level security;

-- profiles: herkes okur, kullanici yalnizca kendi profilini yazar
drop policy if exists "profiles okunabilir" on public.profiles;
create policy "profiles okunabilir" on public.profiles
  for select using (true);

drop policy if exists "kendi profilini guncelle" on public.profiles;
create policy "kendi profilini guncelle" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- posts: herkes okur, kullanici kendi adina yazar ve siler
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

-- follows
drop policy if exists "takipler okunabilir" on public.follows;
create policy "takipler okunabilir" on public.follows
  for select using (true);

drop policy if exists "kendi adina takip et" on public.follows;
create policy "kendi adina takip et" on public.follows
  for insert with check (auth.uid() = follower_id);

drop policy if exists "kendi takibini birak" on public.follows;
create policy "kendi takibini birak" on public.follows
  for delete using (auth.uid() = follower_id);

-- likes
drop policy if exists "begeniler okunabilir" on public.likes;
create policy "begeniler okunabilir" on public.likes
  for select using (true);

drop policy if exists "kendi adina begen" on public.likes;
create policy "kendi adina begen" on public.likes
  for insert with check (auth.uid() = user_id);

drop policy if exists "kendi begenini geri al" on public.likes;
create policy "kendi begenini geri al" on public.likes
  for delete using (auth.uid() = user_id);

-- comments
drop policy if exists "yorumlar okunabilir" on public.comments;
create policy "yorumlar okunabilir" on public.comments
  for select using (true);

drop policy if exists "kendi adina yorum yap" on public.comments;
create policy "kendi adina yorum yap" on public.comments
  for insert with check (auth.uid() = author_id);

drop policy if exists "kendi yorumunu sil" on public.comments;
create policy "kendi yorumunu sil" on public.comments
  for delete using (auth.uid() = author_id);

-- =====================================================================
-- Feed sorgusu
-- Sayaclari ve "ben begendim mi" bilgisini tek sorguda dondurur.
-- Istemciden: supabase.rpc('get_feed', { p_limit: 20, p_before: null })
-- =====================================================================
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
