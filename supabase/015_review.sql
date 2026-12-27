-- =====================================================================
-- devfeed - 015: yayin oncesi ikinci gozden gecirme
-- Onceki dosyalardan (schema.sql, 002-014) sonra SQL Editor'de bir kez calistirin.
-- Yeni ekran getirmez; siniri olmayan alanlari, hizli yazmayi ve bulunan bosluklari kapatir.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Uzunlugu sinirsiz kalmis alanlar: cok uzun bir deger herkesin akisini agirlastirirdi
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Cok hizli yazma siniri. Sayim ayri tabloda: yazilan silinince sinir sifirlanmaz.
-- Bir gunden eski kayitlar, kisi yeniden yazinca silinir. Istemci bu tabloyu goremez.
-- ---------------------------------------------------------------------
create table if not exists private.write_log (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists write_log_idx on private.write_log (user_id, kind, created_at);

-- Sinir dolduysa true; dolmadiysa bu yazmayi da sayar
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

-- Dakikada en cok 10 gonderi, 20 yorum. auth.uid() bossa yazan SQL Editor'dur.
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

-- 011'dekinden farki: dakikalik sinir silinen mesajlari da sayar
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

-- 013'tekinden farki: dakikada en cok 5 soru, status: 'too_fast'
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

-- 014'tekinden farki: ayni anda gelen sikayetler gunluk siniri asamaz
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

  -- Goremedigi etkinlikteki icerik de "yok" sayilir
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

-- ---------------------------------------------------------------------
-- Sohbet bildirimi: her mesaj butun katilimcilarin satirini yeniden yaziyordu. Son bir
-- dakikada gelmis, okunmamis bildirimi olana yeniden yazilmaz.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Etkinlikten cikarma ile ayni anda gelen katilma istegi birbirini beklesin; yoksa
-- cikarilan kisi iceride kalabiliyordu
-- ---------------------------------------------------------------------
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

-- Ayni kod iki etkinlikte varsa bugune en yakin olan acilir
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

-- ---------------------------------------------------------------------
-- Etkinlikten ayrilan ya da cikarilan kisi sohbeti goremedigi icin yazdiklarini da
-- silemiyordu. Sayisini doner, p_delete ile hepsini siler.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Sorumluluk en eski ORGANIZATORE gecer; uyelik tarihi degil organizator olma tarihi
-- ---------------------------------------------------------------------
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

    -- Artik goremeyecegi sikayetlerin bildirimi de kalmasin
    delete from public.notifications n
    where n.user_id = p_user_id
      and n.kind in ('organizer', 'report')
      and not private.is_any_organizer(p_user_id);
  end if;
  return 'done';
end;
$$;

-- 013'tekinden farki: konusmaci listesi bos (null) gelirse hepsini silmek yerine hata verir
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

  -- Yeni eklenen uyeler: aralarinda engel olan ya da olmayan kisi eklenemez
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

  -- Kalan konusmacinin satiri silinmez, yoksa bildirimleri de giderdi. Organizatorle
  -- arasinda engel olan konusmaci formda gorunmez, kayit sirasinda sessizce dusmesin.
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

-- ---------------------------------------------------------------------
-- Fotograflar: yazmasi durdurulan yeni fotograf koyamaz
-- ---------------------------------------------------------------------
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

-- Depodan silinmeyi bekleyen dosyayi yalnizca o toplulugun organizatorleri acabilsin:
-- topluluk, gonderi silinmeden once fotografin satirina yazilir. Bossa genel akis.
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
    -- Hala bir gonderide duruyorsa silinmez
    and not exists (select 1 from public.post_photos ph where ph.path = p_path);
$$;

-- ---------------------------------------------------------------------
-- Blog kapagi: dosyanin kaydinda yukleyen organizatorun kimligi kalmasin, yayindaki
-- kapagi disaridakiler de okuyor. Sutun yoksa ya da izin verilmezse atlanir.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Izinler
-- ---------------------------------------------------------------------
revoke all on private.write_log from anon, authenticated;
revoke execute on function
  private.too_fast(text, int, interval), private.limit_writes(),
  private.lock_attendee(uuid, uuid), private.stamp_organizer(), private.stamp_photo(),
  private.hide_cover_owner()
from public;
revoke execute on function public.my_event_content(uuid, boolean) from public, anon;
grant execute on function public.my_event_content(uuid, boolean) to authenticated;
