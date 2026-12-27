-- =====================================================================
-- devfeed - 016: etkinlik degerlendirmesi ve ilanlar
-- Onceki dosyalardan (schema.sql, 002-015) sonra SQL Editor'de bir kez calistirin.
--
-- Kurallar burada, veritabaninda:
--   * Katilan kisi etkinlik basladiktan sonra bir kez puan verir, isterse degistirir
--   * Organizator sonuclari adsiz gorur; yorumlar en az 3 degerlendirmeden sonra acilir
--   * Ilanlari yalnizca uyeler gorur; engelli ve yazmasi durdurulan kisilerinki gorunmez
--   * Ilan 30 gun sonra kendiliginden kapanir, sahibi yeniden acabilir
--   * Acik ilani olana her uye yazabilir; baslayan yazisma ilan kapaninca da surer
-- =====================================================================

-- ---------------------------------------------------------------------
-- Etkinlik degerlendirmesi
-- ---------------------------------------------------------------------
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

-- Tablodan herkes yalnizca kendi satirini okur, organizator de. Sonuclar asagidaki
-- fonksiyondan, kimin yazdigi olmadan geliyor.
drop policy if exists "kendi degerlendirmesini gor" on public.event_feedback;
create policy "kendi degerlendirmesini gor" on public.event_feedback
  for select using (user_id = auth.uid());
drop policy if exists "kendi degerlendirmesini sil" on public.event_feedback;
create policy "kendi degerlendirmesini sil" on public.event_feedback
  for delete using (user_id = auth.uid());

-- 'saved', 'not_attendee', 'not_started' ya da 'suspended'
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
  -- Duzenleyen kendi etkinligini puanlamaz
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

-- Organizatore sonuclar. Kimin yazdigi ve ne zaman yazdigi hic donmuyor, yorumlar rastgele
-- bir kimlige gore sirali. Engelleme burada bir sey gizlemez: gizleseydi sayilardan kimin
-- yazdigi anlasilirdi. Ucten az degerlendirmede yalnizca sayi doner.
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

-- Hakaret iceren yorumu kaldirmak icin; puan sayilmaya devam eder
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

-- 015'tekinden farki: etkinlikten cikan kisinin degerlendirmesi de sayilir ve silinir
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

-- ---------------------------------------------------------------------
-- Ilanlar
-- ---------------------------------------------------------------------
create table if not exists public.listings (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null references public.profiles(id) on delete cascade,
  -- offer: is ya da staj veren, seek: arayan
  kind       text not null
    check (kind in ('job_offer', 'job_seek', 'internship_offer', 'internship_seek', 'project')),
  title      text not null check (char_length(title) between 5 and 120),
  body       text not null check (char_length(body) between 20 and 3000),
  place      text check (char_length(place) <= 80),
  skills     text[] not null default '{}' check (public.valid_skills(skills)),
  url        text check (url ~* '^https?://[^\s]+$' and char_length(url) <= 500),
  created_at timestamptz not null default now(),
  edited_at  timestamptz,
  -- Bu tarihten sonra kimseye gorunmez. Sahibi kapatinca da simdiye cekilir.
  open_until timestamptz not null default now() + interval '30 days'
);
create index if not exists listings_created_idx on public.listings (created_at desc);
create index if not exists listings_author_idx on public.listings (author_id);

alter table public.listings enable row level security;
-- Tabloyu istemci dogrudan okumaz ve yazmaz, asagidaki fonksiyonlari kullanir
revoke all on public.listings from anon, authenticated;

-- p_group: 'job', 'internship', 'project'; bossa hepsi. p_mine: kendi ilanlarim, kapali olanlar da.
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
    -- Kendi kapali ilani genel listede cikmaz, yalnizca "Benim" ve ilanin sayfasinda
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

-- status: 'saved', 'suspended', 'too_many' (ayni anda 5 acik ilan) ya da 'too_fast' (gunde 10)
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

-- Acik ilanda p_open sureyi bugunden 30 gune uzatir, kapalida yeniden acar.
-- 'done', 'suspended' ya da 'too_many'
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

-- ---------------------------------------------------------------------
-- Ilan sahibine yazma: ortak etkinligi ya da takibi olmayan da yazabilsin. Ilk mesaj bir
-- kayit birakir; ilan kapaninca iki taraf da yazismaya devam edebilir.
-- ---------------------------------------------------------------------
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

-- 011'dekinden farki: p_two'nun acik ilani varsa p_one ona yazabilir (tersi degil)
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

-- ---------------------------------------------------------------------
-- Sikayet: ilanlar da eklendi. Genel akisa bakan organizatorler inceler.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Izinler
-- ---------------------------------------------------------------------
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
