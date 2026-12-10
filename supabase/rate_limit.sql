-- Run after submissions.sql. Basic spam protection for the submit form.
--   * Each person (by IP address) can submit at most 5 spots per hour.
--   * Everyone together can submit at most 100 spots per hour.
-- The IP is stored only as a scrambled code (md5 hash), never the real address.

alter table submissions add column if not exists submitter text;

create or replace function check_submission_limits()
returns trigger
language plpgsql
security definer          -- lets the check count rows the public can't read
set search_path = public
as $$
declare
  ip text := trim(split_part(
    coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''),
    ',', 1));
begin
  -- Don't trust what the app sends for these; set them here.
  new.created_at := now();
  new.status := 'pending';
  new.submitter := case when ip = '' then null else md5(ip) end;

  if new.submitter is not null and (
    select count(*) from submissions
    where submitter = new.submitter
      and created_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'You''ve submitted a lot of spots. Please try again in an hour.';
  end if;

  if (
    select count(*) from submissions
    where created_at > now() - interval '1 hour'
  ) >= 100 then
    raise exception 'Lots of submissions right now. Please try again later.';
  end if;

  return new;
end;
$$;

drop trigger if exists submission_limits on submissions;
create trigger submission_limits
  before insert on submissions
  for each row execute function check_submission_limits();
