-- Run once (after accounts.sql). Smarter "For you" picks, built only from what
-- people do in the app: no AI, so it costs nothing per person.
--
-- Works signed in or not. Your taste comes from:
--   saves (strongest), then getting directions / sharing / opening the website,
--   then opening a spot's card (weakest), from the last 90 days.
-- Picks mix four signals, each scaled 0..1 and then weighted:
--   3 x  people like you   people whose saves overlap yours (cosine similarity,
--                           so someone who saves everything doesn't drown others out)
--   3 x  your friends      what your friends saved (signed in only)
--   2 x  like what you saved   same kind of place near spots you liked,
--                           a bit more if the price matches (works from your first save)
--   1 x  popular nearby    saved by anyone in the last 30 days, more in kinds you like
--   1 x  kinds you like    featured spots in your favorite categories (so delis
--                           you liked in DC lead to featured delis in New York)
-- Only places inside the area on screen (p_s..p_e box), never ones you saved,
-- never events that are over, and at most a few of any one category so the
-- list stays varied. With no taste yet, you get what's popular in the area.

-- Fast lookups of "same category near here".
create index if not exists spots_category_lat on spots (category, lat);
create index if not exists saves_created on saves (created_at);
create index if not exists events_device_spot on events (device, spot_id);

drop function if exists for_you(int);
drop function if exists for_you(int, uuid, float8, float8, float8, float8);

create or replace function for_you(
  p_limit int default 60,
  p_device uuid default null,
  p_s float8 default -90, p_n float8 default 90,
  p_w float8 default -180, p_e float8 default 180
)
returns table (spot_id bigint, score numeric, reason text)
language sql stable security definer set search_path = public
as $$
  with me as (select coalesce(auth.uid(), p_device) as id),

  -- ---------- What you like ----------
  my_saved as (select s.spot_id from saves s, me where s.device = me.id),
  taste_raw as (
    select spot_id, 1.0::numeric as w from my_saved
    union all
    select e.spot_id, case e.name when 'spot_open' then 0.2 else 0.5 end
    from events e
    where p_device is not null and e.device = p_device and e.spot_id is not null
      and e.name in ('spot_open', 'directions', 'share', 'website')
      and e.created_at > now() - interval '90 days'
  ),
  liked as (  -- one weight per spot, capped so tapping a card 20 times isn't a super-save
    select spot_id, least(sum(w), 1.5) as w from taste_raw group by spot_id
  ),
  liked_spots as (
    select sp.id, sp.name, sp.category, sp.price, sp.lat, sp.lon, l.w
    from liked l join spots sp on sp.id = l.spot_id
  ),
  cat_share as (  -- how much of your taste each category is (adds up to 1)
    select category, sum(w) / sum(sum(w)) over () as share
    from liked_spots group by category
  ),

  -- ---------- 1. People like you ----------
  overlap as (
    select o.device, sum(l.w) as ov
    from saves o join liked l using (spot_id), me
    where o.device <> me.id
    group by o.device
  ),
  alike as (  -- the 50 most similar people
    select ov.device,
      ov.ov / sqrt((select sum(w * w) from liked) *
                   (select count(*) from saves t where t.device = ov.device)) as sim
    from overlap ov
    order by sim desc
    limit 50
  ),
  collab as (
    select o.spot_id, sum(a.sim) as pts
    from saves o join alike a using (device)
    group by o.spot_id
  ),

  -- ---------- 2. Your friends ----------
  friendly as (
    select s.spot_id, count(*)::numeric as pts
    from saves s
    where auth.uid() is not null and s.user_id in (select friend_ids(auth.uid()))
    group by s.spot_id
  ),

  -- ---------- 3. Like what you saved ----------
  anchors as (  -- your 15 strongest likes
    select * from liked_spots order by w desc, id desc limit 15
  ),
  similar_places as (
    select c.id as spot_id,
      max(cs.share * a.w
          * (1 - (abs(c.lat - a.lat) + abs(c.lon - a.lon)) / 0.04)   -- closer is better
          * case when c.price is not distinct from a.price then 1.2 else 1 end) as pts,
      (array_agg(a.name order by a.w desc, abs(c.lat - a.lat) + abs(c.lon - a.lon)))[1] as because
    from anchors a
    join cat_share cs on cs.category = a.category
    join spots c on c.category = a.category
      and c.lat between a.lat - 0.02 and a.lat + 0.02
      and c.lon between a.lon - 0.02 and a.lon + 0.02
      and c.id <> a.id
    group by c.id
  ),

  -- ---------- 4. Popular nearby ----------
  popular as (
    select s.spot_id,
      count(*) * (1 + 2 * coalesce(max(cs.share), 0)) as pts
    from saves s
    join spots sp on sp.id = s.spot_id
    left join cat_share cs on cs.category = sp.category
    where s.created_at > now() - interval '30 days'
      and sp.lat between p_s and p_n and sp.lon between p_w and p_e
    group by s.spot_id
  ),

  -- ---------- 5. Featured picks in kinds you like ----------
  -- (so liking delis in DC also surfaces featured delis when you switch to New York)
  kinds as (
    select sp.id as spot_id, cs.share as pts
    from spots sp join cat_share cs on cs.category = sp.category
    where sp.source is null
      and sp.lat between p_s and p_n and sp.lon between p_w and p_e
  ),

  -- ---------- Mix ----------
  parts as (
    select spot_id, pts, 'similar' as src from collab
    union all select spot_id, pts, 'friends' from friendly
    union all select spot_id, pts, 'like' from similar_places where pts > 0
    union all select spot_id, pts, 'popular' from popular
    union all select spot_id, pts, 'kind' from kinds
  ),
  scaled as (  -- each signal scaled 0..1 by its best score
    select spot_id, src, pts / nullif(max(pts) over (partition by src), 0) as v
    from parts
  ),
  scored as (
    select x.spot_id,
      sum(case x.src when 'similar' then 3 when 'friends' then 3
                     when 'like' then 2 else 1 end * coalesce(x.v, 0)) as total,
      coalesce(max(x.v) filter (where x.src = 'friends'), 0) * 3 as f,
      coalesce(max(x.v) filter (where x.src = 'similar'), 0) * 3 as s,
      coalesce(max(x.v) filter (where x.src = 'like'), 0) * 2 as l,
      coalesce(max(x.v) filter (where x.src = 'kind'), 0) as k
    from scaled x
    group by x.spot_id
  ),
  ranked as (
    select sc.*, sp.category, sp.source,
      row_number() over (partition by sp.category order by sc.total desc, sp.id) as nth
    from scored sc
    join spots sp on sp.id = sc.spot_id
    where sp.lat between p_s and p_n and sp.lon between p_w and p_e
      and sc.spot_id not in (select spot_id from my_saved)
      and (sp.ends_at is null or sp.ends_at > now())
  )
  select r.spot_id, round(r.total::numeric, 4),
    case
      when r.f > 0 and r.f >= greatest(r.s, r.l) then 'Your friends saved this'
      when r.s > 0 and r.s >= r.l then 'People who like what you like saved this'
      when r.l > 0 then 'Because you liked ' || (select because from similar_places sp2 where sp2.spot_id = r.spot_id)
      when r.k > 0 and r.k >= 0.5 then 'Picked for you: you like ' || lower(r.category) || ' spots'
      else 'Popular around here'
    end
  from ranked r
  where r.nth <= greatest(4, least(p_limit, 100) / 6)  -- keep the list varied
  order by r.total desc, (r.source is null) desc, r.spot_id
  limit least(p_limit, 100);
$$;

revoke execute on function for_you(int, uuid, float8, float8, float8, float8) from public;
grant execute on function for_you(int, uuid, float8, float8, float8, float8) to anon, authenticated;
