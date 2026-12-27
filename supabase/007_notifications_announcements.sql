-- =====================================================================
-- devfeed - 007: bildirimler, duyurular, profil baglantilari, tablo izinleri
-- Onceki dosyalardan (schema.sql, 002-006) sonra SQL Editor'de bir kez calistirin.
--
-- Kurallar (degistirmek isterseniz yeri yaninda):
--   * Etkinlik sohbetindeki mesajlar tek bildirimde toplanir  -> notify_event_post
--   * Duyuruyu yalnizca organizator yapar                     -> posts politikalari, set_announcement
--   * Oturum acmayan hicbir sey okuyamaz                      -> en alttaki izinler
-- =====================================================================

-- ---------------------------------------------------------------------
-- Profil: ne yaptigi ve LinkedIn
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists headline text
    check (char_length(headline) <= 80),
  -- linkedin.com/in/ adresinden sonraki kisim
  add column if not exists linkedin_username text
    check (linkedin_username ~ '^[^/?#[:space:]]{3,100}$');

-- ---------------------------------------------------------------------
-- Gonderi: duyuru ve duzenlenme zamani
-- ---------------------------------------------------------------------
alter table public.posts
  add column if not exists is_announcement boolean not null default false,
  add column if not exists edited_at timestamptz;

alter table public.posts drop constraint if exists duyuru_etkinlikte_olur;
alter table public.posts add constraint duyuru_etkinlikte_olur
  check (not is_announcement or event_id is not null);

create index if not exists posts_announcements_idx
  on public.posts (event_id, created_at desc) where is_announcement;

-- edited_at'i istemci degil bu trigger yazar, yalnizca metin ya da kod degisince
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

-- Organizator kendi gonderisini duyuru yapar; duyuruyu herhangi bir organizator kaldirabilir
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

-- Yeni sutunlar sona eklendi, bu yuzden post_rows donduren fonksiyonlar bozulmaz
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

-- Duyurular ustte ayrica gosterildigi icin sohbet listesinde tekrar etmez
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

-- ---------------------------------------------------------------------
-- Bildirimler
-- Satirlari yalnizca asagidaki triggerlar yazar. Gonderi ya da yorum silinince
-- bildirimi de silinir.
-- ---------------------------------------------------------------------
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

-- Ayni olay icin ikinci bir satir acilmasin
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

-- Etkinlikteki herkese gider. Sohbet mesajlari kisi basina tek satirda toplanir ve
-- yeni mesajda yeniden okunmamis olur; duyurularin her biri ayri bildirimdir.
create or replace function public.notify_event_post()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.event_id is null then
    return null;
  end if;

  if new.is_announcement then
    -- Kaldirilip yeniden acilan duyuru ikinci kez bildirilmesin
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

-- Etkinlige katilanlar ve toplulugun organizatorleri. Istemciye kapali.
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

-- Uygulama bildirimleri buradan okur. security_invoker sayesinde gonderi ve yorum
-- politikalari gecerli: etkinlikten ayrilan kisi oradaki bildirimleri de gormez.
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

-- p_until: ekranda gorunen en yeni bildirimin zamani; o arada gelenler okunmamis kalir
create or replace function public.mark_notifications_read(p_until timestamptz)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications
  set read_at = now()
  where user_id = auth.uid() and read_at is null and created_at <= p_until;
$$;

-- ---------------------------------------------------------------------
-- Tablo ve fonksiyon izinleri
-- Supabase yeni projelerde tablolari API'ye kendiliginden acmayi birakiyor; bu satirlar
-- olmadan uygulama "permission denied" alir. Hangi satirin gorunecegine yine yukaridaki
-- politikalar karar verir.
-- ---------------------------------------------------------------------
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

-- Kayit ekrani, oturum acilmadan once kullanici adinin alinip alinmadigina bakiyor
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
