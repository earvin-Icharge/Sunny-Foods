-- LOCAL TEST ONLY: one TEST login per role (lesson X-005) for the local copy made by start.sh.
-- Never run this on the real database. Every login uses the one password start.sh makes for the run.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','test+owner@sunnyfoods.com.ph'), ('00000000-0000-0000-0000-0000000000a2','test+master@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-0000000000a3','test+office@sunnyfoods.com.ph'), ('00000000-0000-0000-0000-0000000000a4','test+warehouse@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-0000000000a5','test+driver@sunnyfoods.com.ph'), ('00000000-0000-0000-0000-0000000000a6','test+hr@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-0000000000a7','test+customer@sunnyfoods.com.ph'), ('00000000-0000-0000-0000-0000000000a8','test+agent@sunnyfoods.com.ph');
insert into app.profiles (id, full_name, email, role_key) values
  ('00000000-0000-0000-0000-0000000000a1','Test Owner','test+owner@sunnyfoods.com.ph','owner'), ('00000000-0000-0000-0000-0000000000a2','Test Master Control','test+master@sunnyfoods.com.ph','office'),
  ('00000000-0000-0000-0000-0000000000a3','Test Office','test+office@sunnyfoods.com.ph','office'), ('00000000-0000-0000-0000-0000000000a4','Test Warehouse','test+warehouse@sunnyfoods.com.ph','warehouse'),
  ('00000000-0000-0000-0000-0000000000a5','Test Driver','test+driver@sunnyfoods.com.ph','driver'), ('00000000-0000-0000-0000-0000000000a6','Test HR','test+hr@sunnyfoods.com.ph','hr');
-- "master": an Office login the Owner gave Master Control (settings level 5) personally; there is no Admin role (0033)
insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-0000000000a2','settings',5,'all');
insert into app.customers (id, name, status, address) values ('c0000000-0000-0000-0000-0000000000a7','Test Cafe','approved','Makati');
insert into app.profiles (id, full_name, email, role_key, customer_id) values
  ('00000000-0000-0000-0000-0000000000a7','Test Customer','test+customer@sunnyfoods.com.ph','customer','c0000000-0000-0000-0000-0000000000a7');
insert into app.customer_users (customer_id, profile_id, is_primary) values ('c0000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000a7',true);
insert into app.agents (id, name, referral_code, default_rate) values ('a0000000-0000-0000-0000-0000000000a8','Test Agent','TEST-AGENT',5);
insert into app.profiles (id, full_name, email, role_key, agent_id) values
  ('00000000-0000-0000-0000-0000000000a8','Test Agent','test+agent@sunnyfoods.com.ph','agent','a0000000-0000-0000-0000-0000000000a8');
update app.agents set profile_id = '00000000-0000-0000-0000-0000000000a8' where id = 'a0000000-0000-0000-0000-0000000000a8';
-- the storage's own list of files (the real Supabase has this table; the stand-in server fills it on every upload)
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null,
  metadata jsonb not null default '{}', created_at timestamptz not null default now(), unique (bucket_id, name));
