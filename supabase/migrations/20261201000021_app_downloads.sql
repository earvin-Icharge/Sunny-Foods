-- =====================================================================
-- 0021 ANDROID APP DOWNLOADS (go-live step 8, 2026-12-01)
-- The three Android apps are downloaded from the app itself (/download),
-- not from GitHub, so the code on GitHub can be made private.
-- Bucket "apps" is public (anyone may download the APK files), but nobody
-- can list or change it: GitHub's build uploads through one-time signed
-- upload links that the app server hands out after checking GitHub's
-- signed run token (src/lib/github-oidc.ts). No storage policies needed.
-- =====================================================================
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('apps', 'apps', true, 104857600, array['application/vnd.android.package-archive', 'application/json'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;
