-- 0044 One key per save (Earvin, 2026-12-18: "Build unique key"; rule #67/#85 "use a unique key", gap G15).
--
-- A screen gives every save a key of its own. The server writes that key here in the SAME step as the save itself
-- (one transaction), so:
--   * the same save arriving twice (a double send, a retry after a lost answer) is saved ONCE: the second one finds
--     the key, does nothing, and answers with the first one's result;
--   * a save that was refused leaves no key behind (the key is undone together with the save), so it can be tried again.
-- The key is a fingerprint (sha-256) the server makes from: the person, the screen's key, which save it is and what
-- was sent. Nobody can guess another person's key, and the same key with other content is another key.
-- No words a person reads are stored or made here.

create table app.save_keys (
  key text primary key check (key ~ '^[0-9a-f]{64}$'),
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  result jsonb                                   -- what the first save answered: { "data": ..., "auditId": ... }
);
create index save_keys_created_at on app.save_keys (created_at);

-- Not a business table (no Trash, no change history): a line is a technical marker that is removed after 2 days.
alter table app.save_keys enable row level security;

-- A person writes and reads only their own keys. Nobody may delete one (no delete right, no delete rule):
-- only the nightly clean-up below removes old lines.
create policy save_keys_own_insert on app.save_keys for insert to authenticated
  with check (user_id = auth.uid());
create policy save_keys_own_read on app.save_keys for select to authenticated
  using (user_id = auth.uid());
create policy save_keys_own_update on app.save_keys for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke delete, truncate on app.save_keys from authenticated;

-- Nightly clean-up: a key is only needed while a screen may still send the same save again (minutes).
-- Kept for 2 days, then removed.
create or replace function app.job_clear_save_keys()
returns integer
language plpgsql security definer set search_path = app, public as $$
declare n integer;
begin
  delete from app.save_keys where created_at < now() - interval '2 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function app.job_clear_save_keys() from public, authenticated;

-- The nightly job (00:05 Manila) also clears old keys. Its other lines are unchanged.
select app._patch_function('app.run_daily_jobs()'::regprocedure,
  'perform app.job_remind_new_orders();', 'perform app.job_remind_new_orders();
  perform app.job_clear_save_keys();');
