-- Fingerprint of every app function, to compare the real database with a local copy before a migration
-- replaces functions whole. The real database stores functions WITHOUT their "--" comment lines (found
-- 2026-12-15), so comments and spacing are left out of the fingerprint. Run the same query on both; every line must match.
select p.proname, md5(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')) as fingerprint
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'app'
order by 1, 2;
