-- theSpot review list. Save this in the SQL Editor as "theSpot review" and run it
-- whenever you want to see new suggestions (newest first).
-- Then:  select approve_spot(<id>);   or   select reject_spot(<id>);
select
  id,
  case ai_verdict
    when 'looks_good' then '✅ looks good'
    when 'needs_review' then '🤔 check it'
    when 'reject' then '🚫 likely spam / wrong'
    when 'error' then '⚠️ checker failed'
    else '⏳ not checked yet'
  end as ai_says,
  ai_reason,
  name as they_wrote,
  spot_name as cleaned_name,
  coalesce(found_address, address) as address,
  spot_type, spot_price, spot_category,
  coalesce(spot_why, why_viral) as why_go,
  ai_duplicate_of as maybe_duplicate_of_spot,
  created_at
from submissions
where status = 'pending'
order by created_at desc;
