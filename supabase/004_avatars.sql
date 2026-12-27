-- =====================================================================
-- devfeed - 004: profil fotografi deposu
-- schema.sql calistirildiktan sonra SQL Editor'de bir kez calistirin.
--
-- "avatars" kovasi herkese acik okunur. Herkes yalnizca kendi kullanici
-- kimligini tasiyan klasore yazar: avatars/<kullanici id>/<dosya>
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "kendi avatarini yukle" on storage.objects;
create policy "kendi avatarini yukle" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Silme islemi satiri once okudugu icin bu politika da gerekiyor.
-- Fotograflarin herkese gorunmesi kovanin acik olmasindan geliyor, bundan degil.
drop policy if exists "kendi avatarini gor" on storage.objects;
create policy "kendi avatarini gor" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "kendi avatarini sil" on storage.objects;
create policy "kendi avatarini sil" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
