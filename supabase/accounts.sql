-- Run after saves.sql and events.sql. Accounts, friends and "For you" picks.
--
--   * Accounts use Supabase Auth (email + password). Browsing still works without one.
--   * profiles: a username for each account, plus a private invite code.
--   * friendships: friend requests (pending) and friends (accepted).
--   * Saves made while signed in belong to the account, so they follow the person
--     to any phone, and power "Friends" and "For you".
--   * "For you" uses only theSpot's own data (no AI): people who saved what you
--     saved also saved..., what your friends saved, and your favorite categories.
--
-- Everything goes through the functions below. The tables have no public access.
-- Safe to run twice.

-- ---------- Tables ----------

create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_.]{3,20}$'),
  invite_code text not null unique default substr(md5(gen_random_uuid()::text), 1, 10),
  created_at timestamptz not null default now()
);
alter table profiles enable row level security;

create table if not exists friendships (
  user_id uuid not null references auth.users (id) on delete cascade,   -- who asked
  friend_id uuid not null references auth.users (id) on delete cascade, -- who was asked
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
alter table friendships enable row level security;

-- Saves made while signed in carry the account. (Anonymous saves keep user_id empty.)
alter table saves add column if not exists user_id uuid references auth.users (id) on delete cascade;
create index if not exists saves_user_idx on saves (user_id);
create index if not exists saves_device_idx on saves (device);

-- Usage stats: allow the new event names.
alter table events drop constraint if exists events_name_check;
alter table events add constraint events_name_check check (name in (
  'app_open', 'spot_open', 'filter', 'vibe', 'save', 'unsave', 'share', 'directions',
  'website', 'route', 'plan', 'plan_update', 'submit_open',
  'sign_up', 'sign_in', 'friend_request', 'friend_accept', 'invite_share'
));

-- ---------- Helpers ----------

-- Friends of the signed-in person (accepted, either direction).
create or replace function friend_ids(p_user uuid)
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select case when user_id = p_user then friend_id else user_id end
  from friendships
  where status = 'accepted' and (user_id = p_user or friend_id = p_user);
$$;

create or replace function require_user()
returns uuid
language plpgsql stable
as $$
begin
  if auth.uid() is null then
    raise exception 'Please log in first.';
  end if;
  return auth.uid();
end;
$$;

-- ---------- Saves (replaces the old set_saved) ----------

-- Signed in: the save belongs to the account (device = the account id, so the
-- same person on two phones counts once for trending). Signed out: as before.
create or replace function set_saved(p_spot bigint, p_device uuid, p_saved boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  ip text := trim(split_part(
    coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''),
    ',', 1));
  ip_code text := case when ip = '' then null else md5(ip) end;
  who uuid := coalesce(auth.uid(), p_device);
begin
  if not p_saved then
    delete from saves where spot_id = p_spot and device = who;
    return;
  end if;

  -- Spam limit: at most 60 saves per hour from one internet connection.
  if ip_code is not null and (
    select count(*) from saves
    where ip_hash = ip_code and created_at > now() - interval '1 hour'
  ) >= 60 then
    raise exception 'Too many saves right now. Try again later.';
  end if;

  insert into saves (spot_id, device, ip_hash, user_id)
  values (p_spot, who, ip_code, auth.uid())
  on conflict (spot_id, device) do update set user_id = coalesce(excluded.user_id, saves.user_id);
end;
$$;

-- After signing in: move this phone's anonymous saves into the account.
create or replace function link_device(p_device uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare me uuid := require_user();
begin
  insert into saves (spot_id, device, ip_hash, created_at, user_id)
  select spot_id, me, ip_hash, created_at, me from saves
  where device = p_device and user_id is null
  on conflict (spot_id, device) do nothing;
  delete from saves where device = p_device and user_id is null;
end;
$$;

-- The signed-in person's saved spot ids.
create or replace function my_saves()
returns table (spot_id bigint)
language sql stable security definer set search_path = public
as $$
  select spot_id from saves where user_id = require_user() order by created_at;
$$;

-- ---------- Profile ----------

create or replace function claim_username(p_username text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := require_user();
  name text := lower(trim(p_username));
begin
  if name !~ '^[a-z0-9_.]{3,20}$' then
    return 'Usernames are 3 to 20 letters, numbers, _ or .';
  end if;
  if exists (select 1 from profiles where username = name and id <> me) then
    return 'That username is taken. Try another.';
  end if;
  insert into profiles (id, username) values (me, name)
  on conflict (id) do update set username = excluded.username;
  return 'ok';
end;
$$;

create or replace function my_profile()
returns table (username text, invite_code text)
language sql stable security definer set search_path = public
as $$
  select username, invite_code from profiles where id = require_user();
$$;

-- Delete the signed-in account and everything tied to it (saves, friends, profile).
create or replace function delete_my_account()
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare me uuid := require_user();
begin
  delete from saves where user_id = me or device = me;
  delete from auth.users where id = me;
end;
$$;

-- ---------- Friends ----------

-- Search usernames (at least 2 letters). Shows how each person relates to you.
create or replace function search_users(p_query text)
returns table (username text, status text)
language sql stable security definer set search_path = public
as $$
  select p.username,
    case
      when f.status = 'accepted' then 'friends'
      when f.user_id = require_user() then 'requested'
      when f.friend_id = require_user() then 'wants_you'
      else 'none'
    end
  from profiles p
  left join friendships f
    on (f.user_id = require_user() and f.friend_id = p.id)
    or (f.friend_id = require_user() and f.user_id = p.id)
  where length(trim(p_query)) >= 2
    and p.username like lower(trim(p_query)) || '%'
    and p.id <> require_user()
  order by p.username
  limit 10;
$$;

-- Send a request, or accept theirs if they already asked you.
create or replace function request_friend(p_username text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := require_user();
  them uuid;
begin
  select id into them from profiles where username = lower(trim(p_username));
  if them is null then return 'No one with that username.'; end if;
  if them = me then return 'That''s you!'; end if;
  if exists (select 1 from friendships where user_id = them and friend_id = me) then
    update friendships set status = 'accepted' where user_id = them and friend_id = me;
    return 'friends';
  end if;
  -- Spam limit: 30 requests a day.
  if (select count(*) from friendships where user_id = me
      and created_at > now() - interval '1 day') >= 30 then
    return 'You''ve sent a lot of requests today. Try again tomorrow.';
  end if;
  insert into friendships (user_id, friend_id) values (me, them) on conflict do nothing;
  return 'requested';
end;
$$;

create or replace function respond_friend(p_username text, p_accept boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := require_user();
  them uuid := (select id from profiles where username = lower(trim(p_username)));
begin
  if p_accept then
    update friendships set status = 'accepted' where user_id = them and friend_id = me;
  else
    delete from friendships where user_id = them and friend_id = me and status = 'pending';
  end if;
end;
$$;

create or replace function remove_friend(p_username text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := require_user();
  them uuid := (select id from profiles where username = lower(trim(p_username)));
begin
  delete from friendships
  where (user_id = me and friend_id = them) or (user_id = them and friend_id = me);
end;
$$;

-- Open a friend's invite link: you're friends right away. Returns their username.
create or replace function accept_invite(p_code text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := require_user();
  them uuid;
  name text;
begin
  select id, username into them, name from profiles where invite_code = p_code;
  if them is null or them = me then return null; end if;
  if exists (select 1 from friendships where user_id = me and friend_id = them) then
    update friendships set status = 'accepted' where user_id = me and friend_id = them;
  else
    insert into friendships (user_id, friend_id, status) values (them, me, 'accepted')
    on conflict (user_id, friend_id) do update set status = 'accepted';
  end if;
  return name;
end;
$$;

-- Friends, requests you got, and requests you sent.
create or replace function my_friends()
returns table (username text, status text, saves bigint)
language sql stable security definer set search_path = public
as $$
  select p.username,
    case when f.status = 'accepted' then 'friends'
         when f.friend_id = require_user() then 'wants_you'
         else 'requested' end,
    (select count(*) from saves s where s.user_id = p.id)
  from friendships f
  join profiles p on p.id = case when f.user_id = require_user() then f.friend_id else f.user_id end
  where f.user_id = require_user() or f.friend_id = require_user()
  order by 2, p.username;
$$;

-- Spots your friends saved, and who saved each one.
create or replace function friends_saves()
returns table (spot_id bigint, usernames text[])
language sql stable security definer set search_path = public
as $$
  select s.spot_id, array_agg(p.username order by s.created_at desc)
  from saves s
  join profiles p on p.id = s.user_id
  where s.user_id in (select friend_ids(require_user()))
  group by s.spot_id
  order by count(*) desc, max(s.created_at) desc
  limit 300;
$$;

-- ---------- For you (no AI: theSpot's own data) ----------
-- Score for each spot you haven't saved:
--   + how many of your saves each other person shares with you, for every spot they saved
--     ("people who saved what you saved also saved this")
--   + 3 for each friend who saved it
--   + 1 if it's in one of your favorite categories and others are saving it this month
-- Fine for tens of thousands of saves. Past that, run it on a schedule into a table.
create or replace function for_you(p_limit int default 40)
returns table (spot_id bigint, score numeric, reason text)
language sql stable security definer set search_path = public
as $$
  with me as (select require_user() as id),
  mine as (select s.spot_id from saves s, me where s.device = me.id),
  neighbors as (
    select o.device, count(*)::numeric as overlap
    from saves o join mine using (spot_id), me
    where o.device <> me.id
    group by o.device
  ),
  lookalike as (
    select o.spot_id, sum(n.overlap) as pts
    from saves o join neighbors n using (device)
    where o.spot_id not in (select spot_id from mine)
    group by o.spot_id
  ),
  friendly as (
    select s.spot_id, 3 * count(*)::numeric as pts
    from saves s, me
    where s.user_id in (select friend_ids(me.id))
      and s.spot_id not in (select spot_id from mine)
    group by s.spot_id
  ),
  fav_categories as (
    select sp.category from mine join spots sp on sp.id = mine.spot_id
    group by sp.category order by count(*) desc limit 3
  ),
  popular_in_favs as (
    select s.spot_id, 1::numeric as pts
    from saves s join spots sp on sp.id = s.spot_id
    where sp.category in (select category from fav_categories)
      and s.created_at > now() - interval '30 days'
      and s.spot_id not in (select spot_id from mine)
    group by s.spot_id
  ),
  scored as (
    select spot_id,
      coalesce(sum(pts) filter (where src = 'similar'), 0) as similar_pts,
      coalesce(sum(pts) filter (where src = 'friends'), 0) as friend_pts,
      sum(pts) as total
    from (
      select spot_id, pts, 'similar' as src from lookalike
      union all select spot_id, pts, 'friends' from friendly
      union all select spot_id, pts, 'category' from popular_in_favs
    ) x
    group by spot_id
  )
  select spot_id, total,
    case when friend_pts >= similar_pts and friend_pts > 0 then 'Your friends saved this'
         when similar_pts > 0 then 'People who like what you like saved this'
         else 'Popular in your favorite kinds of places' end
  from scored
  order by total desc
  limit least(p_limit, 100);
$$;

-- ---------- Permissions ----------
-- Only signed-in people can use the account functions; nobody touches the tables directly.
revoke all on function friend_ids(uuid) from public, anon, authenticated;
grant execute on function set_saved(bigint, uuid, boolean) to anon, authenticated;
grant execute on function link_device(uuid), my_saves(), claim_username(text), my_profile(),
  delete_my_account(), search_users(text), request_friend(text), respond_friend(text, boolean),
  remove_friend(text), accept_invite(text), my_friends(), friends_saves(), for_you(int)
  to authenticated;
revoke execute on function link_device(uuid), my_saves(), claim_username(text), my_profile(),
  delete_my_account(), search_users(text), request_friend(text), respond_friend(text, boolean),
  remove_friend(text), accept_invite(text), my_friends(), friends_saves(), for_you(int)
  from public, anon;
