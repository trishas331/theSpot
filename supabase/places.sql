-- Run after labels.sql. Lets the spots table hold the big background layer of
-- places (parks, museums, trails...) from Overture Maps next to the featured spots.
--   source    : empty for featured / trending spots, 'overture' for background places
--   source_id : the place's id in Overture, so a re-import can skip duplicates

alter table spots add column if not exists source text;
alter table spots add column if not exists source_id text unique;

-- Makes "places inside this map area" lookups fast.
create index if not exists spots_source_lat_lon on spots (source, lat, lon);
