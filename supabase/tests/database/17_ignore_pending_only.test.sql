-- SPEC021 / T1 — admin_ignore_candidates only changes pending candidates (CA1).
begin;
select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

delete from public.github_candidates
 where full_name in ('Lote021/Pend', 'Lote021/Appr', 'Lote021/Ign');
delete from public.github_repos where lower(full_name) = 'lote021/appr';
insert into public.github_candidates
  (id, full_name, html_url, state, ignored_reason, reviewed_at, reviewed_by) values
  ('21000000-0000-0000-0000-000000000001', 'Lote021/Pend', 'https://github.com/Lote021/Pend',
   'pending', null, null, null),
  ('21000000-0000-0000-0000-000000000002', 'Lote021/Appr', 'https://github.com/Lote021/Appr',
   'approved', null, '2026-01-01 00:00+00', '00000000-0000-0000-0000-00000000000a'),
  ('21000000-0000-0000-0000-000000000003', 'Lote021/Ign', 'https://github.com/Lote021/Ign',
   'ignored', 'old reason', '2026-01-02 00:00+00', null);
insert into public.github_repos (full_name, category, html_url, tracked) values
  ('Lote021/Appr', 'hen', 'https://github.com/Lote021/Appr', true);

-- anon
set local role anon;
select throws_ok(
  $$select public.admin_ignore_candidates(array['21000000-0000-0000-0000-000000000001'::uuid], 'x')$$,
  '42501', null, 'anon cannot ignore');
reset role;
select ok(not has_function_privilege('anon', 'public.admin_ignore_candidates(uuid[], text)', 'execute'),
  'anon has no execute privilege');

-- authenticated, not admin
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok(
  $$select public.admin_ignore_candidates(array['21000000-0000-0000-0000-000000000001'::uuid], 'x')$$,
  '42501', null, 'a regular user cannot ignore');
reset role;
select is((select state from public.github_candidates where full_name = 'Lote021/Pend'), 'pending',
  'the rejected calls changed nothing');

-- admin
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select throws_ok(
  $$select public.admin_ignore_candidates(array['21000000-0000-0000-0000-000000000001'::uuid], '  ')$$,
  '22023', null, 'a blank reason is rejected');
select throws_ok(
  $$select public.admin_ignore_candidates(array['21000000-0000-0000-0000-000000000001'::uuid], null)$$,
  '22023', null, 'a null reason is rejected');
select is(public.admin_ignore_candidates(array['21000000-0000-0000-0000-000000000001'::uuid,
                                               '21000000-0000-0000-0000-000000000002'::uuid,
                                               '21000000-0000-0000-0000-000000000003'::uuid], ' off-topic '),
  1, 'a mixed batch changes only the pending one');
select is(public.admin_ignore_candidates(array['21000000-0000-0000-0000-000000000001'::uuid,
                                               '21000000-0000-0000-0000-000000000002'::uuid,
                                               '21000000-0000-0000-0000-000000000003'::uuid], 'again'),
  0, 'a batch without pending ones returns 0 without error');
reset role;

select ok((select state = 'ignored' and ignored_reason = 'off-topic' and reviewed_at is not null
                  and reviewed_by = '00000000-0000-0000-0000-00000000000a'
             from public.github_candidates where full_name = 'Lote021/Pend'),
  'the pending candidate is ignored with its reason and reviewer');
select ok((select state = 'approved' and ignored_reason is null
                  and reviewed_at = '2026-01-01 00:00+00'
             from public.github_candidates where full_name = 'Lote021/Appr'),
  'the approved candidate is untouched');
select is((select tracked from public.github_repos where full_name = 'Lote021/Appr'), true,
  'the repo of the approved candidate is still tracked');
select is((select ignored_reason from public.github_candidates where full_name = 'Lote021/Ign'),
  'old reason', 'the reason of the already ignored one is kept');
select is((select reviewed_at from public.github_candidates where full_name = 'Lote021/Ign'),
  '2026-01-02 00:00+00'::timestamptz, 'its review date is kept');
select is((select reviewed_by from public.github_candidates where full_name = 'Lote021/Ign'),
  null, 'its reviewer is kept');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_candidates' and after ->> 'full_name' = 'Lote021/Pend'
              and before ->> 'state' = 'pending' and after ->> 'state' = 'ignored'
              and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'the changed candidate is audited once');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_candidates'
              and after ->> 'full_name' in ('Lote021/Appr', 'Lote021/Ign')),
  0, 'the untouched candidates are not audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_repos' and lower(after ->> 'full_name') = 'lote021/appr'),
  0, 'no repo change is audited');

select * from finish();
rollback;
