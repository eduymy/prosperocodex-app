-- SPEC019 / T1 — undo a mistaken approval (RF1, D1, D2).
-- Errors: 42501 not admin; 22023 empty reason; P0002 candidate not found;
--         55000 (object_not_in_prerequisite_state) candidate is not in 'approved'.
-- Additive only: one new function.
create or replace function public.admin_unapprove_candidate(candidate_id uuid, reason text)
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
  if reason is null or length(btrim(reason)) = 0 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  select * into cand from public.github_candidates where id = candidate_id for update;
  if not found then
    raise exception 'candidate % not found', candidate_id using errcode = 'P0002';
  end if;
  if cand.state <> 'approved' then
    raise exception 'candidate % is not approved (state: %)', candidate_id, cand.state
      using errcode = '55000';
  end if;

  update public.github_candidates
     set state = 'ignored', ignored_reason = btrim(reason), reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = candidate_id;

  update public.github_repos
     set tracked = false
   where lower(full_name) = lower(cand.full_name) and tracked;
end;
$$;

revoke execute on function public.admin_unapprove_candidate(uuid, text) from public, anon;
grant execute on function public.admin_unapprove_candidate(uuid, text) to authenticated;
