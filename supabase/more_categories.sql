-- Run before importing the bigger places list (Dec 2026). theSpot now covers
-- everything people go out to do: restaurants, shopping, salons, spas, nightlife...
-- Adds the "Self-care" type (hair and nail salons, barbers, spas, massage, tattoo).
-- Safe to run twice.

alter table spots drop constraint if exists spots_type_check;
alter table spots add constraint spots_type_check
  check (type in ('Eat', 'Drink', 'Do', 'See', 'Shop', 'Self-care'));

-- The AI checker's suggested type for "Add a spot" posts.
alter table submissions drop constraint if exists submissions_spot_type_check;
alter table submissions add constraint submissions_spot_type_check
  check (spot_type in ('Eat', 'Drink', 'Do', 'See', 'Shop', 'Self-care'));

-- "Self-care" in the Add a spot form.
alter table submissions drop constraint if exists submissions_category_check;
alter table submissions add constraint submissions_category_check check (category in (
  'Food', 'Coffee & treats', 'Drinks', 'Activity', 'Outdoors', 'Free event', 'Shopping', 'Self-care', 'Other',
  'Bakery', 'Cafe', 'Restaurant', 'Bar'
));
