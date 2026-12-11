-- Run before deploying the plan-trip function. Limits how often the AI trip
-- planner can be used, so nobody can run up the bill:
--   * 5 plans per hour per device (or per internet connection)
--   * 300 plans per day in total
-- Only the plan_quota() function can touch this table.

create table if not exists plan_requests (
  id bigint generated always as identity primary key,
  device uuid,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists plan_requests_created on plan_requests (created_at);

alter table plan_requests enable row level security;
-- (No policies on purpose: nobody can read or write it directly.)

-- Returns 'ok' (and counts the request), 'limit' (this person is over their
-- hourly limit) or 'global' (the daily total is used up).
create or replace function plan_quota(p_device uuid, p_ip text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  ip_code text := case when coalesce(p_ip, '') = '' then null else md5(p_ip) end;
begin
  if (select count(*) from plan_requests where created_at > now() - interval '1 day') >= 300 then
    return 'global';
  end if;
  if (select count(*) from plan_requests
      where created_at > now() - interval '1 hour'
        and (device = p_device or (ip_code is not null and ip_hash = ip_code))) >= 5 then
    return 'limit';
  end if;
  insert into plan_requests (device, ip_hash) values (p_device, ip_code);
  return 'ok';
end;
$$;

grant execute on function plan_quota(uuid, text) to anon, authenticated;
