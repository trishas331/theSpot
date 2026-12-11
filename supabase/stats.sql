-- theSpot stats. Paste into Supabase SQL Editor, click Run.
-- (Save it there as a snippet named "theSpot stats" to reuse it.)
-- Change the 7 below to look at a different number of days.

with params as (select 7 as days),
recent as (
  select e.* from events e, params p
  where e.created_at > now() - make_interval(days => p.days)
),
users as (
  select device, count(distinct (created_at at time zone 'America/New_York')::date) as days_active
  from recent group by device
)

-- 1. People
select 1 as sort, 'People' as section, 'Unique people' as item, count(*)::text as value from users
union all
select 2, 'People', 'Came back on another day', count(*) filter (where days_active > 1)::text
  || ' (' || coalesce(round(100.0 * count(*) filter (where days_active > 1) / nullif(count(*), 0)), 0) || '%)'
  from users
union all
select 3, 'People', 'App opens', count(*)::text from recent where name = 'app_open'

-- 2. People per day
union all
select * from (
  select 10 + row_number() over (order by (created_at at time zone 'America/New_York')::date desc) / 1000.0,
         'Per day', to_char((created_at at time zone 'America/New_York')::date, 'Dy Mon DD'),
         count(distinct device)::text || ' people'
  from recent group by (created_at at time zone 'America/New_York')::date
  order by (created_at at time zone 'America/New_York')::date desc limit 14
) d

-- 3. Features used
union all
select * from (
  select 20 + row_number() over (order by count(*) desc) / 1000.0, 'Features used', name, count(*)::text || ' times by ' || count(distinct device) || ' people'
  from recent where name not in ('app_open', 'filter', 'vibe')
  group by name order by count(*) desc
) f

-- 4. Filters and vibes people tap
union all
select * from (
  select 30 + row_number() over (order by count(*) desc) / 1000.0, 'Filters & vibes', detail, count(*)::text
  from recent where name in ('filter', 'vibe') and detail is not null
  group by detail order by count(*) desc limit 12
) v

-- 5. Most opened spots
union all
select * from (
  select 40 + row_number() over (order by count(*) desc) / 1000.0, 'Top spots', s.name, count(*)::text || ' opens'
  from recent r join spots s on s.id = r.spot_id
  where r.name = 'spot_open'
  group by s.name order by count(*) desc limit 15
) t

order by sort;
