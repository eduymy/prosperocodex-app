-- SPEC020 / T1 — admin_reopen_candidate (CA3).
begin;
select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

delete from public.github_candidates
 where full_name in ('Reopen/Appr', 'Reopen/NoRepo', 'Reopen/Pend', 'Reopen/Ign');
delete from public.github_repos where lower(full_name) in ('reopen/appr', 'reopen/ign');
insert into public.github_candidates
  (id, full_name, html_url, state, ignored_reason, reviewed_at, reviewed_by) values
  ('30000000-0000-0000-0000-000000000001', 'Reopen/Appr', 'https://github.com/Reopen/Appr',
   'approved', null, now(), '00000000-0000-0000-0000-00000000000a'),
  ('30000000-0000-0000-0000-000000000002', 'Reopen/NoRepo', 'https://github.com/Reopen/NoRepo',
   'approved', null, now(), '00000000-0000-0000-0000-00000000000a'),
  ('30000000-0000-0000-0000-000000000003', 'Reopen/Pend', 'https://github.com/Reopen/Pend',
   'pending', null, null, null),
  ('30000000-0000-0000-0000-000000000004', 'Reopen/Ign', 'https://github.com/Reopen/Ign',
   'ignored', 'not ps5', now(), '00000000-0000-0000-0000-00000000000a');
-- the approved repo is stored with a different case than its candidate
insert into public.github_repos (full_name, category, html_url, tracked) values
  ('reopen/APPR', 'hen', 'https://github.com/Reopen/Appr', true),
  ('Reopen/Ign', 'hen', 'https://github.com/Reopen/Ign', true);

-- anon
set local role anon;
select throws_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'anon cannot reopen');
reset role;
select ok(not has_function_privilege('anon', 'public.admin_reopen_candidate(uuid)', 'execute'),
  'anon has no execute privilege');

-- authenticated, not admin
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'a regular user cannot reopen');
reset role;
select is((select state from public.github_candidates where full_name = 'Reopen/Appr'), 'approved',
  'the rejected calls changed nothing');

-- admin
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select throws_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-000000000003')$$,
  '55000', null, 'a pending candidate is rejected');
select throws_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-0000000000ff')$$,
  'P0002', null, 'an unknown candidate is rejected');
select lives_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-000000000001')$$,
  'the admin reopens an approved candidate');
select throws_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-000000000001')$$,
  '55000', null, 'reopening twice is rejected');
select lives_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-000000000002')$$,
  'an approved candidate without repo is reopened without failing');
select lives_ok($$select public.admin_reopen_candidate('30000000-0000-0000-0000-000000000004')$$,
  'the admin reopens an ignored candidate');
reset role;

select is((select count(*)::int from public.github_candidates
            where full_name in ('Reopen/Appr', 'Reopen/NoRepo', 'Reopen/Ign') and state = 'pending'
              and ignored_reason is null and reviewed_at is null and reviewed_by is null),
  3, 'all three are pending with the review columns cleared');
select is((select tracked from public.github_repos where lower(full_name) = 'reopen/appr'), false,
  'the repo of the approved candidate (other case) is no longer tracked');
select is((select tracked from public.github_repos where lower(full_name) = 'reopen/ign'), true,
  'the repo of the ignored candidate is untouched');
select is((select count(*)::int from public.github_repos where lower(full_name) = 'reopen/norepo'), 0,
  'no repo is created');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_candidates' and after ->> 'full_name' = 'Reopen/Appr'
              and before ->> 'state' = 'approved' and after ->> 'state' = 'pending'
              and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'the approved candidate change is audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_repos' and lower(after ->> 'full_name') = 'reopen/appr'
              and before ->> 'tracked' = 'true' and after ->> 'tracked' = 'false'
              and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'the repo change is audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_candidates' and after ->> 'full_name' = 'Reopen/Ign'
              and before ->> 'state' = 'ignored' and after ->> 'state' = 'pending'),
  1, 'the ignored candidate change is audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_repos' and lower(after ->> 'full_name') = 'reopen/ign'),
  0, 'no repo change is audited for the ignored one');
select is((select state from public.github_candidates where full_name = 'Reopen/Pend'), 'pending',
  'the pending candidate is unchanged');

select * from finish();
rollback;
