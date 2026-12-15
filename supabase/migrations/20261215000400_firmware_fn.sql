-- SPEC001 / T5 — Firmware range predicate (RF6). Same semantics as in_range in workers/ and apps/web.
-- NULL fmin = no lower bound, NULL fmax = "and later"; NULL/NULL matches every firmware.
create or replace function public.is_valid_for_firmware(fw numeric, fmin numeric, fmax numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (fmin is null or fw >= fmin) and (fmax is null or fw <= fmax);
$$;
