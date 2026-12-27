-- =====================================================================
-- devfeed - 013: etkinlik programi, konusmaciya sorular, kaydedilen gonderiler
-- Onceki dosyalardan (schema.sql, 002-012) sonra SQL Editor'de bir kez calistirin.
--
-- Kurallar (degistirmek isterseniz yeri yaninda):
--   * Programi etkinligi gorebilen herkes gorur, organizator yazar -> save_session
--   * Konusmaci bir uye ya da yalnizca bir ad olabilir. Uye olan etkinlige de
--     katilmis sayilir ve haber alir, isterse kendini listeden cikarir
--   * Sorulari yalnizca iceridekiler gorur, sorar ve oylar   -> session_questions
--   * Oturum basina kisi basina en cok 10 soru                -> ask_question
--   * Kimin oy verdigi kimseye gosterilmez, yalnizca sayisi   -> question_votes
--   * Neyi kaydettigini yalnizca kaydeden gorur               -> saved_posts
-- =====================================================================

-- ---------------------------------------------------------------------
-- Program
-- ---------------------------------------------------------------------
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

-- Uye ise user_id, degilse name dolu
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

-- events politikasi ic sorguda da calisir: etkinligi gormeyen programini da goremez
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

-- ---------------------------------------------------------------------
-- Sorular ve oylar
-- ---------------------------------------------------------------------
create table if not exists public.session_questions (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.event_sessions(id) on delete cascade,
  -- Oturumun etkinligi; okuma politikasi her satirda oturuma bakmasin diye burada da var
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

-- Herkes yalnizca kendi oyunu gorur; sayiyi private.vote_count verir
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

-- ---------------------------------------------------------------------
-- Kaydedilen gonderiler
-- ---------------------------------------------------------------------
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

-- Yeni sutun sona eklendi, post_rows donduren fonksiyonlar bozulmaz.
-- saved_at: soranin bu gonderiyi kaydettigi an, kaydetmediyse bos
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

-- En son kaydedilen en ustte; imlec saved_at. Artik goremedigi gonderi listede cikmaz.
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

-- ---------------------------------------------------------------------
-- Bildirimler: konusmaci eklendi, konusmana soru geldi (oturum basina tek satir)
-- ---------------------------------------------------------------------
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

-- Konusmaci listeden cikinca (kim cikarirsa cikarsin) oturumun bildirimleri de gider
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

-- ---------------------------------------------------------------------
-- Program: okuma ve yazma
-- ---------------------------------------------------------------------
-- Soran kisinin yetkisiyle calisir: soru sayisi disaridakine 0 gorunur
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

-- p_session_id bossa yeni oturum acar. p_speakers: [{"user_id": ...} ya da {"name": ...}]
-- status: 'saved', 'removed_member' (etkinlikten cikarilmis biri konusmaci yapilmak istendi)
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
-- Sorular: okuma ve yazma
-- ---------------------------------------------------------------------
-- Yanitlanmamislar ustte, icinde en cok oy alan once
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

-- 'asked', 'suspended' ya da 'too_many'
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

-- ---------------------------------------------------------------------
-- Etkinlikten cikarma: 012'dekinden farki, kisi programdan da cikar
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Sikayet: 011'deki fonksiyonlardan farki yalnizca 'question' satirlari. Etkinlige bagli
-- oldugu icin soruya o toplulugun organizatorleri bakar.
-- ---------------------------------------------------------------------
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
    elsif p_kind = 'question' then
      delete from public.session_questions q where q.id = p_target_id;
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
