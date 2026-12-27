-- =====================================================================
-- devfeed - 008: sikayet, engelleme, yazma yasagi, hesap silme
-- Onceki dosyalardan (schema.sql, 002-007) sonra SQL Editor'de bir kez calistirin.
--
-- Kim neye bakar:
--   * Etkinlik sohbetindeki sikayetler  -> o toplulugun organizatorleri
--   * Genel akis ve kisi sikayetleri    -> moderates_general acik toplulugun (dtc)
--     organizatorleri. Ileride eklenen topluluklar genel akisa karisamaz.
--   * Organizator yalnizca sikayet edilmis icerigi kaldirabilir, istedigi gonderiyi degil.
--   * Sikayet edenin kim oldugunu organizator goremez.
-- Engelleme iki yonludur: iki kisi birbirinin hicbir seyini goremez.
-- =====================================================================

-- API'nin disariya acmadigi sema. Politikalar buradaki fonksiyonlari kullanir ama
-- istemci cagiramaz; yoksa "beni kim engelledi" sorusunun cevabi okunabilirdi.
create schema if not exists private;

-- ---------------------------------------------------------------------
-- Tablolar
-- ---------------------------------------------------------------------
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

-- Yazmasi durdurulanlar: okuyabilir ama gonderi, yorum, begeni, takip ekleyemez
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
  -- Bossa genel akis ya da kisi sikayeti
  event_id         uuid references public.events(id) on delete cascade,
  post_id          uuid references public.posts(id) on delete set null,
  reason           text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  note             text check (char_length(note) <= 500),
  -- Icerik sonradan silinse de organizator neye bakildigini gorsun; sikayet kapaninca silinir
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

-- ---------------------------------------------------------------------
-- Politikalarin kullandigi yardimcilar
-- ---------------------------------------------------------------------
-- Engelledigim ve beni engelleyen herkes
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

-- ---------------------------------------------------------------------
-- Engelleme: okuma politikalari
-- ---------------------------------------------------------------------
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

-- Kayit ekranindaki kullanici adi kontrolu; hangi sutunlarin acik oldugu 007'de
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

-- ---------------------------------------------------------------------
-- Yazma politikalari: yazmasi durdurulan ekleyemez, engelli kisi takip edilemez.
-- Engelleyenin gonderisine yorum ve begeni, gonderi gorunmedigi icin zaten eklenemez.
-- ---------------------------------------------------------------------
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

-- Engellenince aradaki takipler ve bildirimler de silinir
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

-- Engelledigin kisinin profili gorunmedigi icin liste bu fonksiyonla okunur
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

-- 007'deki halinden tek farki: aralarinda engel olanlara bildirim gitmez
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

-- ---------------------------------------------------------------------
-- Yazma yasagi
-- ---------------------------------------------------------------------
alter table public.suspensions enable row level security;

drop policy if exists "yazma yasagini gor" on public.suspensions;
create policy "yazma yasagini gor" on public.suspensions
  for select using (user_id = auth.uid() or private.moderates_general());

drop policy if exists "yazma yasagini kaldir" on public.suspensions;
create policy "yazma yasagini kaldir" on public.suspensions
  for delete using (private.moderates_general() and user_id <> auth.uid());

-- ---------------------------------------------------------------------
-- Sikayetler
-- Tablo istemciye tumuyle kapali; yazma ve okuma asagidaki fonksiyonlarla.
-- ---------------------------------------------------------------------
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

  -- Goremedigi etkinlikteki icerik de "yok" sayilir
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

  -- actor_id sikayet edilen kisi: bildirimde sikayet edenin adi hic gecmez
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

-- Ayni icerik icin gelen sikayetler tek satirda. Organizator kendi hakkindakini gormez.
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

-- Organizator olmayanda null doner; uygulama "Sikayetler" dugmesini buna gore gosterir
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

-- p_action: dismiss (sorun yok), remove (icerigi kaldir),
-- suspend (varsa icerigi kaldir ve kisinin yazmasini durdur)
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

-- ---------------------------------------------------------------------
-- Hesap silme
-- auth.users satiri silinince profil, gonderi, yorum ve digerleri de silinir.
-- Kisi yalnizca kendini silebilir; gizli anahtar gerekmez. Fotografi olan hesap
-- silinemez, uygulama once depodaki dosyalari siliyor.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Izinler
-- ---------------------------------------------------------------------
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
