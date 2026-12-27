-- =====================================================================
-- devfeed - 006: topluluklar ve etkinlikler
-- Onceki dosyalardan (schema.sql, 002-005) sonra SQL Editor'de bir kez calistirin.
--
-- Kurallar (degistirmek isterseniz yeri yaninda):
--   * Topluluk SQL ile eklenir, is_visible true olanlar uygulamada gorunur.
--   * Etkinligi yalnizca toplulugun organizatoru acar       -> "etkinlik ekle" politikasi
--   * Etkinlige kodla katilinir; kod bossa herkes katilabilir -> join_event
--   * Sohbeti ve katilimcilari yalnizca katilanlar gorur    -> can_enter_event
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tablolar
-- ---------------------------------------------------------------------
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

-- Kod ayri tabloda: events herkese acik okunur, kodu yalnizca organizator gorur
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

-- Yanlis kod denemeleri; kodun deneme yanilmayla bulunmasini zorlastirir.
-- Politikasi yok, yani istemciden hic okunamaz ve yazilamaz.
create table if not exists public.event_code_attempts (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists event_code_attempts_idx
  on public.event_code_attempts (user_id, created_at);

-- event_id bossa gonderi genel akista, doluysa o etkinligin sohbetinde
alter table public.posts
  add column if not exists event_id uuid references public.events(id) on delete cascade;

create index if not exists posts_event_created_idx
  on public.posts (event_id, created_at desc) where event_id is not null;

-- ---------------------------------------------------------------------
-- Yetki yardimcilari
-- security definer: politikalar birbirini cagirip donguye girmesin
-- ---------------------------------------------------------------------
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

-- Sohbete ve katilimci listesine kim girebilir: katilanlar ve organizatorler
create or replace function public.can_enter_event(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.event_attendees a
    where a.event_id = p_event_id and a.user_id = auth.uid()
  ) or public.can_manage_event(p_event_id);
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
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

-- communities politikasi burada da gecerli: gorunmeyen toplulugun etkinligi de gorunmez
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

-- Eklemek icin politika yok: katilim yalnizca join_event ile olur
drop policy if exists "katilimcilari katilanlar gorur" on public.event_attendees;
create policy "katilimcilari katilanlar gorur" on public.event_attendees
  for select using (public.can_enter_event(event_id));

drop policy if exists "etkinlikten ayril" on public.event_attendees;
create policy "etkinlikten ayril" on public.event_attendees
  for delete using (user_id = auth.uid() or public.can_manage_event(event_id));

-- Etkinlik gonderileri: yalnizca iceridekiler okur ve yazar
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

-- Begeni ve yorumlar gonderinin gorunurlugune uyar (posts politikasi ic sorguda da calisir)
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

-- ---------------------------------------------------------------------
-- Etkinlige katilma
-- 'joined', 'wrong_code', 'too_many' ya da 'not_found' dondurur. Hata firlatmiyor,
-- cunku firlatsaydi yanlis denemenin kaydi da geri alinirdi.
-- ---------------------------------------------------------------------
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
    -- 15 dakikada en fazla 10 yanlis deneme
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

-- ---------------------------------------------------------------------
-- Etkinlik kaydetme: p_event_id bossa yeni etkinlik acar.
-- Etkinlik ve kod birlikte yazilir. Yetkiyi yukaridaki politikalar denetler.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Etkinlik okuma: sayac ve "ben katildim mi" bilgisiyle
-- Katilimci sayisi ve kod gerekip gerekmedigi herkese acik, listenin ve kodun kendisi degil.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Gonderi fonksiyonlari: satira etkinlik bilgisi eklendi
-- Donen sutunlar degistigi icin eskileri silinip yeniden kuruluyor. Ortak satir
-- post_rows gorunumunde; security_invoker sayesinde posts politikalari gecerli kalir.
-- ---------------------------------------------------------------------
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

-- Genel akis: etkinlik sohbetleri burada gorunmez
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

-- ---------------------------------------------------------------------
-- Ilk topluluk
-- ---------------------------------------------------------------------
insert into public.communities (slug, name, description, is_visible)
values ('dtc', 'Developer Tech Community', 'Where Technology Meets Network', true)
on conflict (slug) do nothing;

-- Kendinizi organizator yapin. Once uygulamadan kayit olun, sonra kullanici
-- adinizi yazip bu blogu ayrica calistirin:
--
-- insert into public.community_members (community_id, user_id, role)
-- select c.id, p.id, 'organizer'
-- from public.communities c, public.profiles p
-- where c.slug = 'dtc' and p.username = 'KULLANICI_ADIN'
-- on conflict (community_id, user_id) do update set role = 'organizer';
