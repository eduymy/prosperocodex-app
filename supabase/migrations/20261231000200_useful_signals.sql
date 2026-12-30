-- SPEC032 / T1 — firmware_signals only returns releases that widen the matrix (RF1, RF2, CA1, CA2).
-- Same columns, order and security_invoker as 20261222000100_search.sql; only the range condition
-- changes, so the grants stay and the deployed web keeps working (RNF1).
--
-- A release is a signal when it declares some firmware outside the entry's range (D1):
--   * a missing minimum counts as 1.00, on both sides;
--   * a missing release maximum counts as the latest published firmware, or as its own minimum when
--     that is higher ("15.00 onwards" before 15.00 is listed declares at least 15.00, not an empty
--     range);
--   * without the firmware_info row, a missing release maximum has no bound (better one signal too
--     many than losing them);
--   * an entry without maximum covers everything upwards.
-- Legacy "patched" entries keep the previous rule, any different range (RF2): there, a covered range
-- is news.
create or replace view public.firmware_signals with (security_invoker = true) as
select
  c.id             as entry_id,
  c.repo_full_name as repo,
  d.title,
  d.source_url,
  d.published_at,
  d.firmware_min,
  d.firmware_max
from public.firmware_compat c
join public.documents d
  on d.source_kind = 'github'
 and split_part(d.external_id, ':', 1) = lower(c.repo_full_name)
 and split_part(d.external_id, ':', 2) = 'release'
left join public.firmware_info i on i.id = 1
where c.repo_full_name is not null
  and (d.firmware_min is not null or d.firmware_max is not null)
  and d.firmware_source is distinct from 'llm'
  and d.published_at > c.verified_at::timestamptz
  and case
        when c.state = 'patched' then
          d.firmware_min is distinct from c.firmware_min
          or d.firmware_max is distinct from c.firmware_max
        else
          coalesce(d.firmware_min, 1.00) < coalesce(c.firmware_min, 1.00)
          or (c.firmware_max is not null
              and coalesce(
                    d.firmware_max,
                    case when i.latest_firmware is not null
                         then greatest(i.latest_firmware, d.firmware_min) end,
                    'Infinity'::numeric
                  ) > c.firmware_max)
      end
  and not public.firmware_signal_dismissed(c.id, d.source_url);
