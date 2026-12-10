-- Run after places.sql. Anonymous saves, used to work out what's trending.
-- Each phone/browser gets a random code (device). No names or accounts.
-- Nobody can read or change the saves table directly: only through the two
-- functions below, which also limit spam.

create table if not exists saves (
  spot_id bigint not null references spots(id) on delete cascade,
  device uuid not null,
  ip_hash text,
  created_at timestamptz not null default now(),
  primary key (spot_id, device)
);

alter table saves enable row level security;
-- (No policies on purpose: direct reads and writes are blocked.)

-- Save or unsave one spot for one device.
create or replace function set_saved(p_spot bigint, p_device uuid, p_saved boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ip text := trim(split_part(
    coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''),
    ',', 1));
  ip_code text := case when ip = '' then null else md5(ip) end;
begin
  if not p_saved then
    delete from saves where spot_id = p_spot and device = p_device;
    return;
  end if;

  -- Spam limit: at most 60 saves per hour from one internet connection.
  if ip_code is not null and (
    select count(*) from saves
    where ip_hash = ip_code and created_at > now() - interval '1 hour'
  ) >= 60 then
    raise exception 'Too many saves right now. Try again later.';
  end if;

  insert into saves (spot_id, device, ip_hash)
  values (p_spot, p_device, ip_code)
  on conflict do nothing;
end;
$$;

-- Most-saved spots over the last few days (default: 7 days, top 50).
create or replace function trending(p_days int default 7, p_limit int default 50)
returns table (spot_id bigint, saves bigint)
language sql
stable
security definer
set search_path = public
as $$
  select spot_id, count(*) as saves
  from saves
  where created_at > now() - make_interval(days => least(p_days, 30))
  group by spot_id
  order by count(*) desc
  limit least(p_limit, 100);
$$;

grant execute on function set_saved(bigint, uuid, boolean) to anon, authenticated;
grant execute on function trending(int, int) to anon, authenticated;
