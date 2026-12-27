-- =====================================================================
-- devfeed - 011: ozel mesajlar
-- Onceki dosyalardan (schema.sql, 002-010) sonra SQL Editor'de bir kez calistirin.
--
-- Kurallar (degistirmek isterseniz yeri yaninda):
--   * Konusmayi yalnizca iki kisi okur                      -> messages politikasi
--   * Ayni etkinlige katilanlar ya da birbirini takip
--     edenler yazisabilir                                   -> private.message_state
--   * Isteyen mesajlari kapatir; kapaliyken yazamaz da      -> message_settings
--   * Dakikada 30 mesaj, gunde 30 yeni kisi                 -> send_message
--   * Engel surdukce iki taraf da konusmayi goremez, engel kalkinca geri gelir
--   * Etkinlikten ayrilinca ya da takip bitince eski mesajlar okunur, yenisi yazilamaz
--   * Hesap silinince konusmalari karsi taraftan da silinir
--   * Organizator yalnizca sikayet edilen tek mesaji gorur, konusmayi goremez
--
-- Mesajlar uctan uca sifreli degil: veritabanini yoneten kisi okuyabilir.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tablolar
-- ---------------------------------------------------------------------
-- Satiri olmayan uyenin mesajlari acik
create table if not exists public.message_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  is_open boolean not null
);

-- Her konusmanin iki satiri var, biri bir tarafin. Kisi yalnizca kendi satirini
-- gorur: karsidakinin mesaji okuyup okumadigi buradan anlasilmaz.
create table if not exists public.conversations (
  user_id         uuid not null references public.profiles(id) on delete cascade,
  other_id        uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null,
  started_by_me   boolean not null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz,
  read_at         timestamptz,
  -- Konusmayi kendinden silince; bundan eski mesajlar bu kisiye gorunmez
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

-- ---------------------------------------------------------------------
-- Yardimcilar
-- ---------------------------------------------------------------------
-- Iki kisinin konusma kimligi, kim sorarsa sorsun ayni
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

-- Bu kisiye su an yazabilir miyim: 'ok', 'not_found', 'suspended', 'my_off', 'no_tie', 'off'
-- Engelde de 'not_found' doner; "beni engelledi" sorusunun cevabi okunmasin.
-- Mesajlarini kapattigini yalnizca aralarinda bag olan ogrenir.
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

-- ---------------------------------------------------------------------
-- Okuma politikalari
-- Yazma ve guncelleme politikasi yok: hepsi asagidaki fonksiyonlarla.
-- ---------------------------------------------------------------------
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

-- Yazan geri alabilir, mesaj iki taraftan da silinir
drop policy if exists "kendi mesajini sil" on public.messages;
create policy "kendi mesajini sil" on public.messages
  for delete using (sender_id = auth.uid());

-- ---------------------------------------------------------------------
-- Bildirim: kisi basina tek satir, icinde mesajin metni yok
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Gonderme. 'sent', 'too_fast', 'too_many_new' ya da message_state'in cevabi doner.
-- ---------------------------------------------------------------------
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

  -- Once gonderenin, sonra konusmanin kilidi: sinirlar ayni anda gelen isteklerle
  -- asilmasin, iki kisi birbirine ayni anda ilk mesaji yazinca da sorun cikmasin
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

  -- Yazan kisi o ana kadarkileri okumus sayilir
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

-- ---------------------------------------------------------------------
-- Okuma. Bu uc fonksiyon soranin yetkisiyle calisir, yukaridaki politikalar gecerli.
-- ---------------------------------------------------------------------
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

-- Okunmamis mesaji olan konusma sayisi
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

-- Acik konusma bunu birkac saniyede bir sorar: yazabilir miyim, yeni mesaj var mi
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

-- p_until: ekranda gorunen en yeni mesajin zamani; o arada gelen okunmamis kalir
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

-- ---------------------------------------------------------------------
-- Silme
-- ---------------------------------------------------------------------
-- Konusmayi kendinden siler. Karsidaki okumaya devam eder; iki taraf da silince
-- mesajlar veritabanindan kalkar.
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

-- Mesaj kim tarafindan silinirse silinsin listedeki siralama ve bildirim duzelsin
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

  -- Okunacak mesaj kalmadiysa "sana mesaj yazdi" bildirimi de kalmasin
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

-- ---------------------------------------------------------------------
-- Mesajlari acma ve kapatma. Yazmasi durdurulan da kapatabilir.
-- ---------------------------------------------------------------------
create or replace function public.set_messages_open(p_on boolean)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.message_settings (user_id, is_open)
  values (auth.uid(), p_on)
  on conflict (user_id) do update set is_open = excluded.is_open;
$$;

-- ---------------------------------------------------------------------
-- Sikayet: mesaji yalnizca alan sikayet edebilir. Organizatore yalnizca o mesajin
-- kopyasi, yazani ve not gider. Genel akisa bakan organizatorler inceler.
-- 008'deki fonksiyonlardan farki yalnizca 'message' satirlari.
-- ---------------------------------------------------------------------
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
     nullif(trim(p_note), ''), left(v_text, 2000))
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

-- ---------------------------------------------------------------------
-- Izinler
-- ---------------------------------------------------------------------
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
