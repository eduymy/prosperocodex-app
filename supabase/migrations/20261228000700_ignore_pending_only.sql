-- SPEC021 / T1 — bulk ignore only touches pending candidates (RF1, CA1).
-- With a stale list, an approved candidate could be ignored while its repo stayed tracked; that
-- transition belongs to admin_unapprove_candidate. Same signature, errors and grants
-- (create or replace keeps the ACL); returns how many candidates changed.

create or replace function public.admin_ignore_candidates(ids uuid[], reason text)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if reason is null or length(btrim(reason)) = 0 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  update public.github_candidates
     set state = 'ignored', ignored_reason = btrim(reason), reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = any(ids) and state = 'pending';
  get diagnostics n = row_count;
  return n;
end;
$$;
