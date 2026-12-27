-- =====================================================================
-- devfeed - 014: toplulugun blogu
-- Onceki dosyalardan (schema.sql, 002-013) sonra SQL Editor'de bir kez calistirin.
--
-- Blog kurallari:
--   * Yazi topluluga aittir. Yalnizca o toplulugun organizatorleri yazar, duzenler,
--     yayinlar ve siler. Taslaklari organizatorler ortak gorur.
--   * Yayinlanan yaziyi ve kapagini hesabi olmayan da gorur. Uygulamada giris yapmadan
--     okunan tek icerik budur; yorumlar, begeniler ve uyeler disariya kapali kalir.
--   * Yaziyi hangi organizatorun yazdigini yalnizca organizatorler gorur.
--   * Istemci blog_posts tablosuna yazamaz, disaridakiler tabloyu hic okuyamaz: okuma
--     get_blog_posts, yazma save_blog_post ve delete_blog_post uzerinden.
-- =====================================================================

create table if not exists public.blog_posts (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  title        text not null check (char_length(title) <= 150),
  body         text not null check (char_length(body) <= 50000),
  -- Metnin basindan, isaretleri ayiklanmis kisa parca. save_blog_post yazar.
  summary      text not null default '',
  -- "blog-covers" kovasindaki yol: <topluluk kimligi>/<dosya>
  cover_path   text unique check (char_length(cover_path) <= 200),
  cover_width  int check (cover_width between 1 and 20000),
  cover_height int check (cover_height between 1 and 20000),
  -- Bossa taslak
  published_at timestamptz,
  -- Yayindayken degistiyse
  edited_at    timestamptz,
  -- Yazan hesabini silerse yazi toplulukta kalir
  created_by   uuid references public.profiles(id) on delete set null,
  updated_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint kapak_eksiksiz check (num_nonnulls(cover_path, cover_width, cover_height) in (0, 3)),
  constraint yayindaki_yazi_dolu check (
    published_at is null or (char_length(title) >= 3 and body ~ '\S')
  )
);

create index if not exists blog_posts_published_idx
  on public.blog_posts (published_at desc) where published_at is not null;
create index if not exists blog_posts_community_idx on public.blog_posts (community_id);

create table if not exists public.blog_likes (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  blog_post_id uuid not null references public.blog_posts(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, blog_post_id)
);
create index if not exists blog_likes_post_idx on public.blog_likes (blog_post_id);

create table if not exists public.blog_saves (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  blog_post_id uuid not null references public.blog_posts(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, blog_post_id)
);
create index if not exists blog_saves_list_idx on public.blog_saves (user_id, created_at desc);
create index if not exists blog_saves_post_idx on public.blog_saves (blog_post_id);

-- Yorum ya bir gonderiye ya bir yaziya aittir
alter table public.comments
  add column if not exists blog_post_id uuid references public.blog_posts(id) on delete cascade;
alter table public.comments alter column post_id drop not null;
alter table public.comments drop constraint if exists yorum_tek_yere_ait;
alter table public.comments add constraint yorum_tek_yere_ait
  check (num_nonnulls(post_id, blog_post_id) = 1);
create index if not exists comments_blog_created_idx
  on public.comments (blog_post_id, created_at) where blog_post_id is not null;

-- ---------------------------------------------------------------------
-- Yardimcilar
-- ---------------------------------------------------------------------
create or replace function private.is_blog_open(p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.blog_posts b
    join public.communities c on c.id = b.community_id
    where b.id = p_id and b.published_at is not null and c.is_visible
  );
$$;

create or replace function private.can_manage_blog_post(p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.blog_posts b
    where b.id = p_id and public.is_organizer(b.community_id)
  );
$$;

-- Yazidaki isaretleri ayiklayip ilk 200 harfi verir
create or replace function private.blog_summary(p_body text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := p_body;
begin
  v := regexp_replace(v, '```.*?```', ' ', 'g');
  v := regexp_replace(v, '```.*$', ' ');
  v := regexp_replace(v, '\[([^]\n]*)\]\([^)\n]*\)', '\1', 'g');
  v := regexp_replace(v, '^[ \t]*(#{1,3}|[-*]|\d+\.|>)[ \t]+', '', 'gn');
  v := regexp_replace(v, '\*\*|`', '', 'g');
  v := trim(regexp_replace(v, '\s+', ' ', 'g'));
  if char_length(v) > 200 then
    v := regexp_replace(left(v, 200), '\s+\S*$', '') || '…';
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Okuma politikalari
-- ---------------------------------------------------------------------
alter table public.blog_posts enable row level security;
alter table public.blog_likes enable row level security;
alter table public.blog_saves enable row level security;

drop policy if exists "yazilari organizatorler gorur" on public.blog_posts;
create policy "yazilari organizatorler gorur" on public.blog_posts
  for select to authenticated using (public.is_organizer(community_id));

drop policy if exists "kendi yazi begenini gor" on public.blog_likes;
create policy "kendi yazi begenini gor" on public.blog_likes
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "yayindaki yaziyi begen" on public.blog_likes;
create policy "yayindaki yaziyi begen" on public.blog_likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not private.is_suspended()
    and private.is_blog_open(blog_post_id)
  );
drop policy if exists "yazi begenisini geri al" on public.blog_likes;
create policy "yazi begenisini geri al" on public.blog_likes
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "kaydettigin yaziyi gor" on public.blog_saves;
create policy "kaydettigin yaziyi gor" on public.blog_saves
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "yayindaki yaziyi kaydet" on public.blog_saves;
create policy "yayindaki yaziyi kaydet" on public.blog_saves
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_blog_open(blog_post_id));
drop policy if exists "yazi kaydini kaldir" on public.blog_saves;
create policy "yazi kaydini kaldir" on public.blog_saves
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "yorumlar okunabilir" on public.comments;
create policy "yorumlar okunabilir" on public.comments
  for select using (
    case
      when post_id is not null then exists (select 1 from public.posts p where p.id = post_id)
      else private.is_blog_open(blog_post_id)
    end
    and author_id <> all (array(select private.hidden_user_ids()))
  );

drop policy if exists "kendi adina yorum yap" on public.comments;
create policy "kendi adina yorum yap" on public.comments
  for insert with check (
    auth.uid() = author_id
    and not private.is_suspended()
    and case
      when post_id is not null then exists (select 1 from public.posts p where p.id = post_id)
      else private.is_blog_open(blog_post_id)
    end
  );

-- Yazinin altindaki yorumu organizator sikayet beklemeden de silebilir
drop policy if exists "yazidaki yorumu organizator siler" on public.comments;
create policy "yazidaki yorumu organizator siler" on public.comments
  for delete to authenticated
  using (blog_post_id is not null and private.can_manage_blog_post(blog_post_id));

-- ---------------------------------------------------------------------
-- Yazilari okuma. Giris yapmadan cagrilabilen tek okuma fonksiyonu.
-- p_id verilirse tek yazi metniyle, yoksa p_list: 'published', 'saved' ya da 'drafts'.
-- Yazan, duzenleyen ve updated_at yalnizca organizatore; sayilar yalnizca uyeye dolu gelir.
-- ---------------------------------------------------------------------
create or replace function public.get_blog_posts(
  p_id     uuid default null,
  p_list   text default 'published',
  p_limit  int default 20,
  p_before timestamptz default null
)
returns table (
  id             uuid,
  community_id   uuid,
  community_name text,
  title          text,
  summary        text,
  body           text,
  cover          jsonb,
  published_at   timestamptz,
  edited_at      timestamptz,
  updated_at     timestamptz,
  like_count     bigint,
  comment_count  bigint,
  liked_by_me    boolean,
  saved_at       timestamptz,
  can_manage     boolean,
  writer_name    text,
  editor_name    text
)
language sql stable security definer set search_path = ''
as $$
  with me as materialized (
    select auth.uid() as id, array(select private.hidden_user_ids()) as hidden
  )
  select
    b.id, b.community_id, c.name, b.title, b.summary,
    case when p_id is not null then b.body end,
    case when b.cover_path is not null then
      jsonb_build_object('path', b.cover_path, 'width', b.cover_width, 'height', b.cover_height)
    end,
    b.published_at, b.edited_at,
    case when m.manages then b.updated_at end,
    case when me.id is null then 0 else (
      select count(*) from public.blog_likes l
      where l.blog_post_id = b.id and l.user_id <> all (me.hidden)
    ) end,
    case when me.id is null then 0 else (
      select count(*) from public.comments co
      where co.blog_post_id = b.id and co.author_id <> all (me.hidden)
    ) end,
    exists (
      select 1 from public.blog_likes l where l.blog_post_id = b.id and l.user_id = me.id
    ),
    s.created_at,
    m.manages,
    case when m.manages then coalesce(w.display_name, w.username) end,
    case when m.manages then coalesce(e.display_name, e.username) end
  from public.blog_posts b
  join public.communities c on c.id = b.community_id
  cross join me
  cross join lateral (select public.is_organizer(b.community_id) as manages) m
  left join public.blog_saves s on s.blog_post_id = b.id and s.user_id = me.id
  left join public.profiles w on w.id = b.created_by
  left join public.profiles e on e.id = b.updated_by
  where case
    when p_id is not null then
      b.id = p_id and ((b.published_at is not null and c.is_visible) or m.manages)
    when p_list = 'published' then
      b.published_at is not null and c.is_visible
      and (p_before is null or b.published_at < p_before)
    when p_list = 'saved' then
      s.created_at is not null and b.published_at is not null and c.is_visible
      and (p_before is null or s.created_at < p_before)
    when p_list = 'drafts' then
      b.published_at is null and m.manages
      and (p_before is null or b.updated_at < p_before)
    else false
  end
  order by
    case p_list
      when 'saved' then s.created_at
      when 'drafts' then b.updated_at
      else b.published_at
    end desc
  limit least(p_limit, 50);
$$;

-- ---------------------------------------------------------------------
-- Yazma. p_id bossa yeni yazi acar. p_known_at: duzenleyenin elindeki updated_at; o
-- arada baska bir organizator kaydettiyse uzerine yazilmaz.
-- status: 'saved', 'conflict'. old_cover: artik kullanilmayan, depodan silinecek kapak.
-- ---------------------------------------------------------------------
create or replace function public.save_blog_post(
  p_id           uuid,
  p_community_id uuid,
  p_title        text,
  p_body         text,
  p_cover        jsonb,
  p_is_published boolean,
  p_known_at     timestamptz default null
)
returns table (status text, id uuid, updated_at timestamptz, old_cover text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_old     public.blog_posts;
  v_new     public.blog_posts;
  v_title   text := trim(coalesce(p_title, ''));
  v_body    text := coalesce(p_body, '');
  v_path    text := p_cover ->> 'path';
begin
  if p_id is not null then
    select * into v_old from public.blog_posts b where b.id = p_id for update;
  end if;
  if (p_id is not null and v_old.id is null)
     or not public.is_organizer(coalesce(v_old.community_id, p_community_id)) then
    raise exception 'Bu yaziyi duzenleme yetkin yok';
  end if;
  if v_path is not null and split_part(v_path, '/', 1)
     is distinct from coalesce(v_old.community_id, p_community_id)::text then
    raise exception 'Kapak bu toplulugun klasorunde degil';
  end if;
  if p_id is not null and v_old.updated_at is distinct from p_known_at then
    return query select 'conflict'::text, v_old.id, v_old.updated_at, null::text;
    return;
  end if;

  if p_id is null then
    insert into public.blog_posts as b
      (community_id, title, body, summary, cover_path, cover_width, cover_height,
       published_at, created_by, updated_by)
    values
      (p_community_id, v_title, v_body, private.blog_summary(v_body), v_path,
       (p_cover ->> 'width')::int, (p_cover ->> 'height')::int,
       case when p_is_published then now() end, auth.uid(), auth.uid())
    returning * into v_new;
  else
    update public.blog_posts b set
      title = v_title, body = v_body, summary = private.blog_summary(v_body),
      cover_path = v_path,
      cover_width = (p_cover ->> 'width')::int, cover_height = (p_cover ->> 'height')::int,
      published_at = case when p_is_published then coalesce(b.published_at, now()) end,
      edited_at = case
        when not p_is_published or b.published_at is null then null
        when (b.title, b.body, b.cover_path) is distinct from (v_title, v_body, v_path) then now()
        else b.edited_at
      end,
      updated_by = auth.uid(),
      -- Ayni islemde iki kez kaydedilse de deger degissin
      updated_at = clock_timestamp()
    where b.id = p_id
    returning * into v_new;
  end if;

  return query select 'saved'::text, v_new.id, v_new.updated_at,
    case when v_old.cover_path is distinct from v_new.cover_path then v_old.cover_path end;
end;
$$;

-- Depodan silinecek kapagin yolunu doner
create or replace function public.delete_blog_post(p_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_cover text;
begin
  delete from public.blog_posts b
  where b.id = p_id and public.is_organizer(b.community_id)
  returning b.cover_path into v_cover;
  if not found then
    raise exception 'Bu yaziyi silme yetkin yok';
  end if;
  return v_cover;
end;
$$;

-- ---------------------------------------------------------------------
-- Kapaklar. Kova herkese acik DEGIL: taslagin kapagini yalnizca organizator, yayindakini
-- herkes acar. Bunu depo her istekte veritabanina sorar.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'blog-covers',
  'blog-covers',
  false,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- private semasi girissiz ziyaretciye kapali, o yuzden bu ikisi public'te
create or replace function public.is_blog_cover_open(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.blog_posts b
    join public.communities c on c.id = b.community_id
    where b.cover_path = p_path and b.published_at is not null and c.is_visible
  );
$$;

create or replace function private.can_edit_blog_cover(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community_members m
    where m.user_id = auth.uid() and m.role = 'organizer'
      and m.community_id::text = split_part(p_path, '/', 1)
  );
$$;

-- Topluluk basina en cok 1000 dosya
create or replace function private.can_add_blog_cover(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_edit_blog_cover(p_path) and (
    select count(*) from storage.objects o
    where o.bucket_id = 'blog-covers'
      and split_part(o.name, '/', 1) = split_part(p_path, '/', 1)
  ) < 1000;
$$;

drop policy if exists "yayindaki kapagi herkes gorur" on storage.objects;
create policy "yayindaki kapagi herkes gorur" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'blog-covers' and public.is_blog_cover_open(name));

drop policy if exists "kapagi organizator gorur" on storage.objects;
create policy "kapagi organizator gorur" on storage.objects
  for select to authenticated
  using (bucket_id = 'blog-covers' and private.can_edit_blog_cover(name));

drop policy if exists "kapagi organizator yukler" on storage.objects;
create policy "kapagi organizator yukler" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'blog-covers' and private.can_add_blog_cover(name));

drop policy if exists "kapagi organizator siler" on storage.objects;
create policy "kapagi organizator siler" on storage.objects
  for delete to authenticated
  using (bucket_id = 'blog-covers' and private.can_edit_blog_cover(name));

-- Supabase, depoda dosyasi olan hesabin silinmesini engelleyebiliyor. Kapaklar toplulukta
-- kaldigi icin once yukleyenle bagi kesilir; sutun yoksa ya da izin verilmezse atlanir.
create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Oturum gerekli';
  end if;
  begin
    update storage.objects set owner = null, owner_id = null
    where bucket_id = 'blog-covers' and owner_id = auth.uid()::text;
  exception when undefined_column or insufficient_privilege then
    null;
  end;
  delete from auth.users where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------
-- Bildirim: yaziya yorum gelince yaziyi acan organizatore, yazi basina tek satir
-- ---------------------------------------------------------------------
alter table public.notifications
  add column if not exists blog_post_id uuid references public.blog_posts(id) on delete cascade;
create index if not exists notifications_blog_idx on public.notifications (blog_post_id);

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in (
    'comment', 'like', 'follow', 'event_post', 'announcement', 'report', 'message', 'organizer',
    'speaker', 'question', 'blog_comment'
  ));
create unique index if not exists notifications_blog_comment_idx
  on public.notifications (user_id, blog_post_id) where kind = 'blog_comment';

create or replace function public.notify_comment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.blog_post_id is null then
    insert into public.notifications (user_id, actor_id, kind, post_id, comment_id)
    select p.author_id, new.author_id, 'comment', p.id, new.id
    from public.posts p
    where p.id = new.post_id and p.author_id <> new.author_id;
    return null;
  end if;

  -- Organizatorlukten cikana gitmez
  insert into public.notifications (user_id, actor_id, kind, blog_post_id)
  select b.created_by, new.author_id, 'blog_comment', b.id
  from public.blog_posts b
  join public.community_members m
    on m.community_id = b.community_id and m.user_id = b.created_by and m.role = 'organizer'
  where b.id = new.blog_post_id and b.created_by <> new.author_id
    and not exists (
      select 1 from public.blocks x
      where (x.blocker_id = b.created_by and x.blocked_id = new.author_id)
         or (x.blocker_id = new.author_id and x.blocked_id = b.created_by)
    )
  on conflict (user_id, blog_post_id) where kind = 'blog_comment'
  do update set actor_id = excluded.actor_id, created_at = now(), read_at = null;
  return null;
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
  left(coalesce(c.content, p.content, s.title, b.title), 140) as excerpt,
  n.session_id,
  n.blog_post_id
from public.notifications n
join public.profiles a on a.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.events e on e.id = n.event_id
left join public.event_sessions s on s.id = n.session_id
left join public.blog_posts b on b.id = n.blog_post_id
where case
  when n.kind in ('follow', 'report', 'message', 'organizer') then true
  when n.kind = 'event_post'   then public.can_enter_event(n.event_id)
  when n.kind = 'comment'      then p.id is not null and c.id is not null
  when n.kind = 'speaker'      then s.id is not null
  when n.kind = 'question'     then s.id is not null and public.can_enter_event(s.event_id)
  -- blog_posts tablosunu yalnizca organizatorler okur
  when n.kind = 'blog_comment' then b.published_at is not null
  else p.id is not null
end;

-- ---------------------------------------------------------------------
-- Sikayet: 013'teki fonksiyonlardan farki, yorumun bir yaziya ait olabilmesi.
-- Yazidaki yoruma genel akisa bakan organizatorler bakar.
-- ---------------------------------------------------------------------
alter table public.reports
  add column if not exists blog_post_id uuid references public.blog_posts(id) on delete set null;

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
  photos         jsonb,
  blog_post_id   uuid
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
    ),
    max(r.blog_post_id::text)::uuid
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
-- Izinler
-- ---------------------------------------------------------------------
revoke all on public.blog_posts, public.blog_likes, public.blog_saves from anon, authenticated;
grant select on public.blog_posts to authenticated;
grant select, delete on public.blog_likes, public.blog_saves to authenticated;
grant insert (user_id, blog_post_id) on public.blog_likes, public.blog_saves to authenticated;
grant insert (blog_post_id) on public.comments to authenticated;

revoke execute on function
  private.is_blog_open(uuid), private.can_manage_blog_post(uuid), private.blog_summary(text),
  private.can_edit_blog_cover(text), private.can_add_blog_cover(text)
from public;
grant execute on function
  private.is_blog_open(uuid), private.can_manage_blog_post(uuid),
  private.can_edit_blog_cover(text), private.can_add_blog_cover(text)
to authenticated;

revoke execute on function
  public.get_blog_posts(uuid, text, int, timestamptz), public.is_blog_cover_open(text),
  public.save_blog_post(uuid, uuid, text, text, jsonb, boolean, timestamptz),
  public.delete_blog_post(uuid), public.get_open_reports()
from public, anon;
grant execute on function
  public.save_blog_post(uuid, uuid, text, text, jsonb, boolean, timestamptz),
  public.delete_blog_post(uuid), public.get_open_reports()
to authenticated;
-- Girissiz ziyaretciye acik olanlar yalnizca bu ikisi (ve kayittaki kullanici adi kontrolu)
grant execute on function
  public.get_blog_posts(uuid, text, int, timestamptz), public.is_blog_cover_open(text)
to anon, authenticated;
