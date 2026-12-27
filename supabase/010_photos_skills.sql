-- =====================================================================
-- devfeed - 010: gonderi fotograflari, teknolojiler, kodla etkinlik bulma
-- Onceki dosyalardan (schema.sql, 002-009) sonra SQL Editor'de bir kez calistirin.
--
-- Fotograf kurallari:
--   * "post-photos" kovasi herkese acik degil. Bir fotografi yalnizca gonderisini
--     gorebilen acabilir; etkinlik sohbetindeki fotografi yalnizca icerideki gorur,
--     engel de gecerlidir. Bunu depo her istekte veritabanina sorarak denetler.
--   * Gonderi silininca fotograf hemen kimseye acilmaz olur. Dosyanin kendisini depodan
--     uygulama siler; o an silinemezse photo_trash listesinde kalir, sonra yine denenir.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Teknolojiler
-- ---------------------------------------------------------------------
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

-- Kisi arama teknolojilere ve ne yaptigina da bakar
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

-- Etkinlige katilanlar; ad, ne yaptigi ya da teknolojiyle aranir, teknolojiyle suzulur.
-- Listeyi kimin gorebilecegine event_attendees politikasi karar verir.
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

-- Suzme dugmeleri: bu etkinliktekilerin en cok yazdigi teknolojiler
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

-- ---------------------------------------------------------------------
-- Kodla etkinlik bulma: karsilama ekraninda etkinlik secmeden kod yazilir.
-- Deneme siniri join_event ile ortak. Ayni kod birden cok etkinlikteyse en yenisi.
-- status: 'joined', 'wrong_code', 'too_many'
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Gonderi fotograflari
-- ---------------------------------------------------------------------
create table if not exists public.post_photos (
  -- Depodaki yolu: <yazarin kimligi>/<dosya>. Bir dosya yalnizca bir gonderide olabilir.
  path     text primary key check (char_length(path) <= 200),
  post_id  uuid not null references public.posts(id) on delete cascade,
  position smallint not null check (position between 0 and 3),
  width    int not null check (width between 1 and 20000),
  height   int not null check (height between 1 and 20000),
  unique (post_id, position)
);

alter table public.post_photos enable row level security;

-- posts politikasi ic sorguda da calisir: gonderiyi gormeyen fotografini da goremez
drop policy if exists "fotograf gonderisiyle gorunur" on public.post_photos;
create policy "fotograf gonderisiyle gorunur" on public.post_photos
  for select using (exists (select 1 from public.posts p where p.id = post_id));

-- Yolun kendi klasorunde olmasi sart: yoksa biri, gordugu bir sohbet fotografini
-- kendi herkese acik gonderisine baglayip disariya acabilirdi
drop policy if exists "kendi gonderisine fotograf ekle" on public.post_photos;
create policy "kendi gonderisine fotograf ekle" on public.post_photos
  for insert with check (
    split_part(path, '/', 1) = auth.uid()::text
    and exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
  );

revoke all on public.post_photos from anon, authenticated;
grant select, insert on public.post_photos to authenticated;

-- Gonderi ve fotograflari ya birlikte yazilir ya hic. Yetkiyi politikalar denetler.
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

-- Yeni sutun sona eklendi, post_rows donduren fonksiyonlar bozulmaz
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

-- ---------------------------------------------------------------------
-- Silinen gonderilerin depoda kalan dosyalari
-- Depodaki dosya SQL ile silinemiyor, bunu istemci yapar. Liste istemciye kapali.
-- ---------------------------------------------------------------------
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

-- Kendi dosyasini herkes, digerlerini genel akisa bakan organizatorler temizler:
-- organizatorun kaldirdigi gonderinin fotograflari da silinebilsin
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

-- ---------------------------------------------------------------------
-- Sikayet: organizator, sikayet edilen gonderinin fotografini da gorur
-- (yazarla arasinda engel olsa bile). Sikayet kapaninca bu izin biter.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Depo
-- ---------------------------------------------------------------------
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

-- Kendi klasorundeki dosyalar. Depo tablosunu istemci yetkisiyle taramak her satirda
-- asagidaki okuma politikasini calistirir ve yavastir, o yuzden security definer.
create or replace function private.my_photo_files()
returns setof text
language sql stable security definer set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'post-photos'
    and o.name >= auth.uid()::text || '/' and o.name < auth.uid()::text || '0';
$$;

-- Hesap silinirken depodan kaldirilacak dosyalarin tam listesi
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

-- Kisi basina en cok 500 dosya; depoyu tek kisinin doldurmasini onler
drop policy if exists "gonderi fotografi yukle" on storage.objects;
create policy "gonderi fotografi yukle" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'post-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not private.is_suspended()
    and (select count(*) from private.my_photo_files()) < 500
  );

-- security definer DEGIL: soruyu soran kisinin yetkisiyle calisir, yani post_photos ve
-- posts politikalari gecerlidir.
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

-- ---------------------------------------------------------------------
-- Izinler
-- ---------------------------------------------------------------------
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
