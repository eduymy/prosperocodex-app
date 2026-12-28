-- SPEC020 / T1 — send a reviewed candidate back to the queue ("Deshacer", RF3, CA3).
-- Errors: 42501 not admin; P0002 candidate not found;
--         55000 (object_not_in_prerequisite_state) candidate is already 'pending'.
-- An approved candidate also stops being tracked; an ignored one leaves its repo untouched.
-- Additive only: one new function.
create or replace function public.admin_reopen_candidate(candidate_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cand public.github_candidates;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select * into cand from public.github_candidates where id = candidate_id for update;
  if not found then
    raise exception 'candidate % not found', candidate_id using errcode = 'P0002';
  end if;
  if cand.state = 'pending' then
    raise exception 'candidate % is already pending', candidate_id using errcode = '55000';
  end if;

  update public.github_candidates
     set state = 'pending', ignored_reason = null, reviewed_at = null, reviewed_by = null
   where id = candidate_id;

  if cand.state = 'approved' then
    update public.github_repos
       set tracked = false
     where lower(full_name) = lower(cand.full_name) and tracked;
  end if;
end;
$$;

revoke execute on function public.admin_reopen_candidate(uuid) from public, anon;
grant execute on function public.admin_reopen_candidate(uuid) to authenticated;
