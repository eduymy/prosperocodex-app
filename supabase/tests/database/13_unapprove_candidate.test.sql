-- SPEC019 / T1 — admin_unapprove_candidate (CA1).
begin;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

delete from public.github_candidates where full_name in ('Unap/One', 'Unap/NoRepo', 'Unap/Pend', 'Unap/Ign');
delete from public.github_repos where lower(full_name) = 'unap/one';
insert into public.github_candidates (id, full_name, description, html_url, stars, state) values
  ('20000000-0000-0000-0000-000000000001', 'Unap/One', 'One', 'https://github.com/Unap/One', 5, 'approved'),
  ('20000000-0000-0000-0000-000000000002', 'Unap/NoRepo', 'Two', 'https://github.com/Unap/NoRepo', 5, 'approved'),
  ('20000000-0000-0000-0000-000000000003', 'Unap/Pend', 'Three', 'https://github.com/Unap/Pend', 5, 'pending'),
  ('20000000-0000-0000-0000-000000000004', 'Unap/Ign', 'Four', 'https://github.com/Unap/Ign', 5, 'ignored');
-- the repo is stored with a different case than the candidate
insert into public.github_repos (full_name, category, description, html_url, tracked)
values ('unap/ONE', 'hen', 'One', 'https://github.com/Unap/One', true);

-- anon
set local role anon;
select throws_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000001', 'x')$$,
  '42501', null, 'anon cannot unapprove');
reset role;

-- authenticated, not admin
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000001', 'x')$$,
  '42501', null, 'a regular user cannot unapprove');
reset role;
select is((select state::text from public.github_candidates where full_name = 'Unap/One'), 'approved',
  'the rejected calls changed nothing');

-- admin
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select throws_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000001', '  ')$$,
  '22023', null, 'a blank reason is rejected');
select throws_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000001', null)$$,
  '22023', null, 'a null reason is rejected');
select throws_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000003', 'x')$$,
  '55000', null, 'a pending candidate is rejected');
select throws_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000004', 'x')$$,
  '55000', null, 'an ignored candidate is rejected');
select throws_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-0000000000ff', 'x')$$,
  'P0002', null, 'an unknown candidate is rejected');
select lives_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000001', '  added by mistake ')$$,
  'the admin unapproves a candidate');
select lives_ok($$select public.admin_unapprove_candidate('20000000-0000-0000-0000-000000000002', 'no repo')$$,
  'a candidate without repo is unapproved without failing');
reset role;

select is((select state::text || ':' || ignored_reason || ':' || (reviewed_by = '00000000-0000-0000-0000-00000000000a')::text
             from public.github_candidates where full_name = 'Unap/One'),
  'ignored:added by mistake:true', 'candidate ignored with trimmed reason and reviewer');
select is((select tracked from public.github_repos where lower(full_name) = 'unap/one'), false,
  'the repo (other case) is no longer tracked');
select is((select state::text from public.github_candidates where full_name = 'Unap/NoRepo'), 'ignored',
  'without repo the candidate changes anyway');
select is((select count(*)::int from public.github_repos where lower(full_name) = 'unap/norepo'), 0,
  'no repo is created');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_candidates' and after ->> 'full_name' = 'Unap/One'
              and after ->> 'state' = 'ignored' and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'the candidate change is audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_repos' and lower(after ->> 'full_name') = 'unap/one'
              and after ->> 'tracked' = 'false' and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'the repo change is audited');

select * from finish();
rollback;
