#!/bin/bash
# Tries migration 0042 (saved pictures of a product) on a local copy set up like the real system on the day it
# goes live: products that already show a picture (two of them the SAME file), one without, one in Trash.
# Ends with "PRODUCT PICTURES CHECK OK" or stops with the reason. Local only: it never touches the real database.
H=/var/lib/postgresql/sf; PORT=54329; DB=sf_photos_check
Q="psql -h $H -p $PORT -U postgres -d $DB -q -At -v ON_ERROR_STOP=1"
M="$(dirname $0)/../migrations"
NEW=$(ls $M/*_product_photos.sql 2>/dev/null)
[ -f "$NEW" ] || { echo "STOP: the product pictures migration file was not found"; exit 1; }
psql -h $H -p $PORT -U postgres -qc "drop database if exists $DB" -c "create database $DB" >/dev/null || { echo "STOP: the local database is not running"; exit 1; }
$Q -f "$(dirname $0)/00_supabase_stub.sql" >/dev/null || { echo "STOP: the stand-in for Supabase did not load"; exit 1; }
for f in $M/*.sql; do
  [ "$f" = "$NEW" ] && break
  out=$($Q -f "$f" 2>&1) || { echo "STOP: $f did not load"; echo "$out" | grep -v NOTICE | head -10; exit 1; }
done
[ "$($Q -c "select to_regclass('app.product_photos') is null")" = "t" ] || { echo "STOP: the copy already has the new table before the migration"; exit 1; }
# the state of the real system: pictures already on products
$Q >/dev/null <<'SQL' || { echo "STOP: the set-up rows did not save"; exit 1; }
update app.products set photo_path = 'public:products/same-file.jpg' where sku in ('ST-RIBEYE','ST-CHUCK');
update app.products set photo_path = 'public:products/strip.jpg' where sku = 'ST-STRIP';
update app.products set photo_path = 'public:products/trash.jpg', deleted_at = now() where sku = 'ST-TOPBL';
update app.products set photo_path = null where sku = 'SA-BPEP';
SQL
WITH=$($Q -c "select count(*) from app.products where photo_path is not null")
[ "$WITH" -ge 4 ] || { echo "STOP: the set-up did not give 4 products a picture (got $WITH)"; exit 1; }
FP="select md5(string_agg(id::text || coalesce(photo_path, '-'), '|' order by id)) from app.products"
BEFORE=$($Q -c "$FP")
out=$($Q -f "$NEW" 2>&1) || { echo "STOP: the migration did not load on the copy"; echo "$out" | grep -v NOTICE | head -10; exit 1; }
[ -n "$BEFORE" ] && [ "$BEFORE" = "$($Q -c "$FP")" ] || { echo "STOP: the migration changed the picture a product shows"; exit 1; }
$Q <<'SQL' || { echo "STOP: a check failed (see the line above)"; exit 1; }
do $$ begin
  assert (select count(*) from app.product_photos) = (select count(*) from app.products where photo_path is not null),
    'one saved picture per product that shows a picture';
  assert not exists (select 1 from app.products p where p.photo_path is not null
      and not exists (select 1 from app.product_photos f where f.product_id = p.id and f.path = p.photo_path and f.deleted_at is null)),
    'every picture a product shows is saved for that product (also for a product in Trash)';
  assert (select count(*) = 2 from app.product_photos where path = 'public:products/same-file.jpg'),
    'two products that show the same file each keep it';
  assert not exists (select 1 from app.product_photos f join app.products p on p.id = f.product_id where p.sku = 'SA-BPEP'),
    'a product without a picture has no saved picture';
end $$;
-- after the migration: the product gets a new picture, the old one stays saved
update app.products set photo_path = 'public:products/cooked.webp' where sku = 'ST-RIBEYE';
do $$ begin
  assert (select array_agg(f.path order by f.path) = array['public:products/cooked.webp','public:products/same-file.jpg']
          from app.product_photos f join app.products p on p.id = f.product_id where p.sku = 'ST-RIBEYE' and f.deleted_at is null),
    'after a new picture the product has both saved: the old and the new';
  assert (select count(*) = 1 from app.product_photos f join app.products p on p.id = f.product_id where p.sku = 'ST-CHUCK'),
    'the other product that showed the same file still has only that one';
end $$;
SQL
psql -h $H -p $PORT -U postgres -qc "drop database if exists $DB" >/dev/null
echo "PRODUCT PICTURES CHECK OK"
