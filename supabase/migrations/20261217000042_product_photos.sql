-- 0042 Saved pictures of a product (Earvin, 2026-12-17: "Use these pictures instead but don't delete the old one
-- just save it cause the boss might want to use the raw one instead. There should be options in the product page
-- to choose pictures.")
--
-- A product keeps every picture it has ever shown, and the boss picks which one is shown.
--   app.products.photo_path  = THE picture that is shown. Unchanged: every screen keeps reading it.
--   app.product_photos       = the saved pictures of a product (new).
-- A trigger saves a picture the moment a product starts to show it, whoever writes it (the product form, the new
-- picture chooser, a data change), so no writer can forget to keep it. Nothing is ever removed from the list.

create table app.product_photos (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references app.products (id),
  path text not null check (path like 'public:%')   -- a file in the public picture storage, as photo_path names it
);
-- No change history of its own: people never edit these lines, and the product's history already shows each
-- change of its picture (photo_path).
select app.make_business_table('product_photos', false);

-- One line per product and file (also makes a double tap safe).
create unique index product_photos_uq on app.product_photos (product_id, path) where deleted_at is null;

-- Read: staff who may open products. Nobody writes a line directly: there is no insert or update policy,
-- lines are made only by the trigger below.
create policy product_photos_staff_read on app.product_photos for select to authenticated
  using (app.is_staff() and app.can('products', 1::smallint));

create or replace function app.keep_product_photo()
returns trigger
language plpgsql security definer set search_path = app, public as $$
begin
  if new.photo_path is not null and (tg_op = 'INSERT' or new.photo_path is distinct from old.photo_path) then
    insert into app.product_photos (product_id, path) values (new.id, new.photo_path)
    on conflict (product_id, path) where deleted_at is null do nothing;
  end if;
  return null;
end $$;

create trigger products_keep_photo after insert or update of photo_path on app.products
  for each row execute function app.keep_product_photo();

-- The pictures the products show today are the first saved pictures.
insert into app.product_photos (product_id, path)
select p.id, p.photo_path from app.products p where p.photo_path is not null
on conflict (product_id, path) where deleted_at is null do nothing;
