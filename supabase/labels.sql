-- Run after setup.sql. Adds labels so theSpot can cover more than food:
--   type   : Eat, Drink, Do, See, Shop
--   price  : Free, $, $$, $$$
--   source_url : where we found it (TikTok, article, Reddit thread...)
--   starts_at / ends_at : only for one-time events; empty for places that are always there

alter table spots add column if not exists type text
  check (type in ('Eat', 'Drink', 'Do', 'See', 'Shop'));
alter table spots add column if not exists price text
  check (price in ('Free', '$', '$$', '$$$'));
alter table spots add column if not exists source_url text;
alter table spots add column if not exists starts_at timestamptz;
alter table spots add column if not exists ends_at timestamptz;

-- Label the 15 existing spots.
update spots set type = 'Eat' where category in ('Bakery', 'Cafe', 'Restaurant') and type is null;
update spots set type = 'Drink' where category = 'Bar' and type is null;
