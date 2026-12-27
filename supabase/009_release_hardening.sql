-- =====================================================================
-- devfeed - 009: yayin oncesi sikilastirma
-- Onceki dosyalardan (schema.sql, 002-008) sonra SQL Editor'de bir kez calistirin.
-- Yeni ozellik yok; kapatilanlar:
--   * Oturum acmayan biri butun kullanici adlarini listeleyebiliyordu
--   * Istemci gonderi ve yorum tarihini kendisi yazabiliyordu: ileri tarihli bir
--     gonderi akisin en ustunde kalirdi
--   * "Ada" ve "ada" iki ayri hesap olabiliyordu
-- =====================================================================

-- ---------------------------------------------------------------------
-- Kullanici adi: harf, rakam, alt cizgi; buyuk kucuk harf farki sayilmaz
-- ---------------------------------------------------------------------
-- Kurala uymayan eski adlar duzeltilir, yoksa asagidaki kurallar eklenemezdi
update public.profiles
set username = left(regexp_replace(username, '[^A-Za-z0-9_]', '_', 'g'), 21)
               || '_' || left(id::text, 8)
where username !~ '^[A-Za-z0-9_]{3,30}$';

update public.profiles p
set username = left(p.username, 21) || '_' || left(p.id::text, 8)
where exists (
  select 1 from public.profiles older
  where lower(older.username) = lower(p.username)
    and (older.created_at, older.id) < (p.created_at, p.id)
);

alter table public.profiles drop constraint if exists kullanici_adi_bicimi;
alter table public.profiles add constraint kullanici_adi_bicimi
  check (username ~ '^[A-Za-z0-9_]{3,30}$');

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

-- Kayit ekrani tek bir ada bakabilir, listeyi okuyamaz
create or replace function public.username_taken(p_username text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where lower(p.username) = lower(p_username)
  );
$$;

revoke execute on function public.username_taken(text) from public;
grant execute on function public.username_taken(text) to anon, authenticated;

drop policy if exists "kullanici adi alinmis mi" on public.profiles;
revoke all on public.profiles from anon;
revoke select (id, username) on public.profiles from anon;

-- Adsiz kayitta (ornegin Supabase panelinden eklenen kullanici) ad artik
-- e-postadan turetilmiyor; e-postanin bir kismi herkese gorunurdu
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'username', 'uye_' || left(new.id::text, 8)),
    new.raw_user_meta_data ->> 'display_name'
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Istemcinin yazabildigi sutunlar
-- Tarih, kimlik ve duyuru isareti gibi sutunlari istemci sonradan degistiremez.
-- Hangi satira yazabilecegine yine politikalar karar verir.
-- ---------------------------------------------------------------------
revoke insert, update on
  public.profiles, public.posts, public.comments, public.likes, public.follows,
  public.blocks, public.events, public.event_codes
from authenticated;

grant update (display_name, bio, headline, avatar_url, github_username, linkedin_username)
  on public.profiles to authenticated;

grant insert (author_id, content, code_snippet, code_language, event_id, is_announcement)
  on public.posts to authenticated;
grant update (content, code_snippet, code_language) on public.posts to authenticated;

grant insert (post_id, author_id, content)   on public.comments to authenticated;
grant insert (user_id, post_id)              on public.likes    to authenticated;
grant insert (follower_id, following_id)     on public.follows  to authenticated;
grant insert (blocker_id, blocked_id)        on public.blocks   to authenticated;

grant insert (id, community_id, title, description, venue, starts_at)
  on public.events to authenticated;
grant update (title, description, venue, starts_at) on public.events to authenticated;
grant insert (event_id, code), update (code) on public.event_codes to authenticated;

-- ---------------------------------------------------------------------
-- Etkinlige katilma: 006'dakinden iki farki var. Ayni kisinin istekleri sirayla
-- isleniyor (ayni anda yuzlerce istek deneme sinirini asabiliyordu) ve bir gunden
-- eski yanlis denemeler siliniyor.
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

  insert into public.event_attendees (event_id, user_id)
  values (p_event_id, v_user)
  on conflict do nothing;

  insert into public.community_members (community_id, user_id)
  values (v_community, v_user)
  on conflict do nothing;

  return 'joined';
end;
$$;

-- ---------------------------------------------------------------------
-- Fotograf deposu: uygulama kisi basina tek fotograf tutuyor. Sinir, birinin
-- uygulama disindan binlerce dosya yukleyip depoyu doldurmasini onluyor.
-- ---------------------------------------------------------------------
drop policy if exists "kendi avatarini yukle" on storage.objects;
create policy "kendi avatarini yukle" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (
      select count(*) from storage.objects mine
      where mine.bucket_id = 'avatars'
        and (storage.foldername(mine.name))[1] = auth.uid()::text
    ) < 10
  );

-- ---------------------------------------------------------------------
-- Sikayet kapaninca icerigin kopyasiyla birlikte sikayet notu da silinir
-- ---------------------------------------------------------------------
create or replace function private.clear_closed_report()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.note := null;
  new.snapshot := null;
  return new;
end;
$$;

revoke execute on function private.clear_closed_report() from public;

drop trigger if exists clear_closed_report on public.reports;
create trigger clear_closed_report before update on public.reports
  for each row when (new.resolved_at is not null)
  execute function private.clear_closed_report();

update public.reports set note = null
where resolved_at is not null and note is not null;
