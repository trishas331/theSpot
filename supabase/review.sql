-- Run after rate_limit.sql. Reviewing "Add a spot" suggestions.
--
-- How it works:
--   1. Someone suggests a spot in the app -> a 'pending' row in submissions.
--   2. The AI checker (Edge Function check-spot) looks it up on the map, checks
--      for duplicates and spam, and fills in the ai_* columns below with a
--      verdict: looks_good, needs_review or reject. It never publishes anything.
--   3. You look at the list (supabase/review_queue.sql) and decide:
--        select approve_spot(12);   -- puts suggestion #12 on the map
--        select reject_spot(12);    -- hides it from the list
--
-- Safe to run twice.

-- Statuses: pending -> approved / rejected.
alter table submissions drop constraint if exists submissions_status_check;
alter table submissions add constraint submissions_status_check
  check (status in ('pending', 'approved', 'rejected'));

-- What the AI checker found.
alter table submissions add column if not exists ai_checked_at timestamptz;
alter table submissions add column if not exists ai_verdict text
  check (ai_verdict in ('looks_good', 'needs_review', 'reject', 'error'));
alter table submissions add column if not exists ai_reason text;
alter table submissions add column if not exists ai_duplicate_of bigint;
-- Cleaned-up details for the map, used by approve_spot().
alter table submissions add column if not exists spot_name text;
alter table submissions add column if not exists spot_category text;
alter table submissions add column if not exists spot_type text
  check (spot_type in ('Eat', 'Drink', 'Do', 'See', 'Shop'));
alter table submissions add column if not exists spot_price text
  check (spot_price in ('Free', '$', '$$', '$$$'));
alter table submissions add column if not exists spot_why text;
alter table submissions add column if not exists found_address text;
alter table submissions add column if not exists neighborhood text;
alter table submissions add column if not exists lat double precision;
alter table submissions add column if not exists lon double precision;
alter table submissions add column if not exists spot_id bigint;

-- The public app may only fill in the form fields, never the AI or review
-- columns (so nobody can mark their own suggestion "looks_good").
revoke insert on submissions from anon, authenticated;
grant insert (name, category, address, why_viral) on submissions to anon, authenticated;

-- Put a suggestion on the map. Run in the SQL Editor:  select approve_spot(12);
create or replace function approve_spot(p_id bigint)
returns text
language plpgsql
set search_path = public
as $$
declare
  s submissions;
  new_id bigint;
begin
  select * into s from submissions where id = p_id;
  if not found then
    return 'No suggestion #' || p_id;
  end if;
  if s.status = 'approved' then
    return 'Already on the map as spot #' || s.spot_id;
  end if;
  if s.lat is null or s.lon is null then
    return 'No map location for #' || p_id || '. Set it first, e.g.: '
      || 'update submissions set lat = 38.88, lon = -77.10 where id = ' || p_id || ';';
  end if;

  insert into spots (name, category, neighborhood, address, lat, lon, why_viral, type, price)
  values (
    coalesce(s.spot_name, s.name),
    coalesce(s.spot_category, s.category),
    s.neighborhood,
    coalesce(s.found_address, s.address),
    s.lat, s.lon,
    coalesce(s.spot_why, s.why_viral),
    s.spot_type,
    s.spot_price
  )
  returning id into new_id;

  update submissions set status = 'approved', spot_id = new_id where id = p_id;
  return 'Approved: "' || coalesce(s.spot_name, s.name) || '" is now spot #' || new_id;
end;
$$;

-- Hide a suggestion from the review list. Run:  select reject_spot(12);
create or replace function reject_spot(p_id bigint)
returns text
language sql
set search_path = public
as $$
  update submissions set status = 'rejected' where id = p_id and status = 'pending'
  returning 'Rejected #' || id;
$$;

-- Only you (in the SQL Editor) can run these, not the app.
revoke execute on function approve_spot(bigint) from public, anon, authenticated;
revoke execute on function reject_spot(bigint) from public, anon, authenticated;
