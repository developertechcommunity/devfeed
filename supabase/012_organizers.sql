-- =====================================================================
-- devfeed - 012: organizator ekleme, katilimci cikarma, durdurulanlar listesi
-- Onceki dosyalardan (schema.sql, 002-011) sonra SQL Editor'de bir kez calistirin.
--
-- Kurallar (degistirmek isterseniz yeri yaninda):
--   * Her toplulugun bir sorumlusu var: ilk eklenen organizator  -> keep_one_owner
--   * Organizator ekleyip cikarmayi yalnizca sorumlu yapar       -> set_organizer
--   * Sorumlu ayrilirsa en eski organizator sorumlu olur         -> pass_ownership
--   * Etkinlikten cikarilan ayni kodla geri gelemez              -> event_removals
--   * Organizatorler etkinlikten cikarilamaz                     -> remove_attendee
-- =====================================================================

-- ---------------------------------------------------------------------
-- Topluluk sorumlusu
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Organizatorler. Listeyi o toplulugun organizatorleri gorur.
-- ---------------------------------------------------------------------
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

-- 'done', ya da yazmasi durdurulmus biri icin 'suspended' doner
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

    -- Artik goremeyecegi sikayetlerin bildirimi de kalmasin
    delete from public.notifications n
    where n.user_id = p_user_id
      and n.kind in ('organizer', 'report')
      and not private.is_any_organizer(p_user_id);
  end if;
  return 'done';
end;
$$;

-- ---------------------------------------------------------------------
-- Etkinlikten cikarma
-- ---------------------------------------------------------------------
create table if not exists public.event_removals (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_removals_user_idx on public.event_removals (user_id);

-- Politikasi yok: istemci yalnizca asagidaki fonksiyonlari kullanir
alter table public.event_removals enable row level security;
revoke all on public.event_removals from anon, authenticated;

-- Organizator artik satiri dogrudan silemez; silseydi kisi ayni kodla geri gelirdi
drop policy if exists "etkinlikten ayril" on public.event_attendees;
create policy "etkinlikten ayril" on public.event_attendees
  for delete using (user_id = auth.uid());

-- 'done' ya da 'organizer'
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

-- Kisi geri eklenmez, yalnizca yeniden katilabilir
create or replace function public.allow_attendee(p_event_id uuid, p_user_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.event_removals r
  where r.event_id = p_event_id and r.user_id = p_user_id
    and public.can_manage_event(p_event_id);
$$;

-- Cikarilan kisi hicbir yoldan geri giremesin diye denetim tablonun kendisinde.
-- Asagidaki iki fonksiyon ayni denetimi once yapip anlasilir bir cevap doner.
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

-- 009'dakinden tek farki: cikarilmis kisiye dogru kodda 'removed' doner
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

-- 010'dakinden tek farki: cikarilmis kisiye 'removed' doner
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

-- ---------------------------------------------------------------------
-- Yazmasi durdurulanlar: genel akisa bakan organizatorler gorur, baskasina bos doner
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Izinler
-- ---------------------------------------------------------------------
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
