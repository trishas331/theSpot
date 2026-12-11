-- Run after submissions.sql. The "Add a spot" form now covers more than food,
-- so allow its new categories (old ones stay allowed for older rows).
alter table submissions drop constraint if exists submissions_category_check;
alter table submissions add constraint submissions_category_check check (category in (
  'Food', 'Coffee & treats', 'Drinks', 'Activity', 'Outdoors', 'Free event', 'Shopping', 'Other',
  'Bakery', 'Cafe', 'Restaurant', 'Bar'
));
-- Allow a pasted link in the "why go" box.
alter table submissions drop constraint if exists submissions_why_viral_check;
alter table submissions add constraint submissions_why_viral_check check (char_length(why_viral) <= 800);
