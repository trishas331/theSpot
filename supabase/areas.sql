-- Run once. The areas (cities) theSpot covers, in one table.
-- The app, the trip planner, the spot checker and the import scripts all read
-- this list, so adding a city is: add a row here + upload its places.
-- No app code changes and no function redeploys.
--
-- s/n/w/e: the area's box (south and north latitude, west and east longitude).
-- home_lat/home_lon: where the map opens for this area.
-- town: added to place names typed with no city (", Arlington, VA").

create table if not exists areas (
  key text primary key check (key ~ '^[a-z0-9-]{2,30}$'),
  name text not null,            -- "New York" (area menu)
  short text not null,           -- "NYC" (next to the logo)
  covers text not null,          -- "the five boroughs, Jersey City..." (menu + AI)
  s float8 not null, n float8 not null, w float8 not null, e float8 not null,
  home_lat float8 not null, home_lon float8 not null,
  town text not null,
  sort int not null default 100, -- order in the menu
  active boolean not null default true,
  check (s < n and w < e and home_lat between s and n and home_lon between w and e)
);

alter table areas enable row level security;
drop policy if exists "Anyone can read areas" on areas;
create policy "Anyone can read areas" on areas for select using (true);
-- (No insert/update policies: only you change areas, in the SQL editor.)
grant select on areas to anon, authenticated;

insert into areas (key, name, short, covers, s, n, w, e, home_lat, home_lon, town, sort) values
  ('dc', 'DC area', 'DC', 'DC, Maryland, Northern Virginia, Baltimore and Delaware',
   38.4, 39.95, -77.9, -74.95, 38.8875, -77.0935, ', Arlington, VA', 10),
  ('ny', 'New York', 'NYC', 'the five boroughs, Jersey City, Hoboken, Newark and North Jersey',
   40.45, 41.1, -74.5, -73.65, 40.7235, -73.995, ', New York, NY', 20)
on conflict (key) do nothing;

-- To add a city later (example, Boston), run something like:
--   insert into areas (key, name, short, covers, s, n, w, e, home_lat, home_lon, town, sort)
--   values ('boston', 'Boston', 'BOS', 'Boston, Cambridge and Somerville',
--           42.2, 42.5, -71.25, -70.95, 42.3601, -71.0589, ', Boston, MA', 30);
-- then load its places (see README: "Adding a city").
