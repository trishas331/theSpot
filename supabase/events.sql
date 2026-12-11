-- Run once. Anonymous usage tracking: what people do in the app, so you can
-- see daily users, who comes back, popular spots and features.
-- No names or accounts: "device" is the same random code used for saves.
-- The app can only ADD events; nobody can read them except you (dashboard / SQL editor).

create table if not exists events (
  id bigint generated always as identity primary key,
  device uuid not null,
  name text not null check (name in (
    'app_open', 'spot_open', 'filter', 'vibe', 'save', 'unsave', 'share',
    'directions', 'website', 'route', 'plan', 'plan_update', 'submit_open'
  )),
  spot_id bigint,
  detail text check (char_length(detail) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists events_created on events (created_at);
create index if not exists events_device on events (device);

alter table events enable row level security;

drop policy if exists "Anyone can add events" on events;
create policy "Anyone can add events" on events for insert with check (true);
-- (No select policy: the public can't read events.)
