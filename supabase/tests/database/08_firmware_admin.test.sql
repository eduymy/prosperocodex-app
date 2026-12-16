-- SPEC011 / T1–T3 — firmware matrix admin: RLS, audit, validation and dismissed signals
-- (CA1, CA2, CA3).
begin;
select plan(46);

-- Fixture (rolled back) ----------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

delete from public.firmware_compat;
delete from public.firmware_info;
delete from public.admin_audit;
insert into public.github_repos (full_name, category, tracked) values
  ('fw-test/Tracked', 'payload', true),
  ('fw-test/Untracked', 'payload', false)
on conflict do nothing;
update public.github_repos set tracked = true where full_name = 'fw-test/Tracked';
update public.github_repos set tracked = false where full_name = 'fw-test/Untracked';

insert into public.firmware_info (latest_firmware, latest_source_url, latest_verified_at, stale_after_days)
values (14.00, 'https://example.org/latest', current_date, 30);
insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
values
  ('pl-a', 'Payload A', 'payload', 'fw-test/Tracked', 1.00, 13.60, 'works', 'https://example.org/a', current_date - 10),
  ('pl-b', 'Payload B', 'payload', 'fw-test/Tracked', 1.00, 13.60, 'works', 'https://example.org/b', current_date - 10);

insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at, firmware_min, firmware_max)
values
  ('github', 'fw-test/tracked:release:1', 'https://example.org/rel1', 'v2.0', 'fw-h1', now() - interval '2 days', now(), 1.00, 14.00),
  ('github', 'fw-test/tracked:release:2', 'https://example.org/rel2', 'v2.1', 'fw-h2', now() - interval '1 day', now(), 1.00, 14.00);

-- Schema ---------------------------------------------------------------------------------------
select has_table('public', 'firmware_signal_dismissals', 'firmware_signal_dismissals exists');
select is((select count(*)::int from public.firmware_signals), 4, 'two entries x two releases = 4 signals');

-- CA2: validation (as postgres, no RLS in the way) ----------------------------------------------
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('bad-src', 'X', 'hen', 1.00, 'works', 'https://www.mediafire.com/file/x', current_date)$$,
  '23514', null, 'a banned domain in source_url is rejected');
select throws_ok(
  $$update public.firmware_info set latest_source_url = 'https://mega.nz/x'$$,
  '23514', null, 'a banned domain in latest_source_url is rejected');
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('future', 'X', 'hen', 1.00, 'works', 'https://example.org/f', current_date + 2)$$,
  'FW001', null, 'a future verified_at is rejected');
select throws_ok(
  $$update public.firmware_compat set verified_at = current_date + 2 where id = 'pl-a'$$,
  'FW001', null, 'a future verified_at on update is rejected');
select throws_ok(
  $$update public.firmware_info set latest_verified_at = current_date + 2$$,
  'FW001', null, 'a future latest_verified_at is rejected');
select lives_ok(
  $$update public.firmware_compat set verified_at = current_date where id = 'pl-a'$$,
  'today is a valid verified_at');
update public.firmware_compat set verified_at = current_date - 10 where id = 'pl-a';
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, repo_full_name, firmware_min, state, source_url, verified_at)
    values ('bad-repo', 'X', 'hen', 'fw-test/Nope', 1.00, 'works', 'https://example.org/r', current_date)$$,
  'FW002', null, 'a repo that is not in github_repos is rejected');
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, repo_full_name, firmware_min, state, source_url, verified_at)
    values ('bad-repo', 'X', 'hen', 'fw-test/Untracked', 1.00, 'works', 'https://example.org/r', current_date)$$,
  'FW002', null, 'a repo that is not tracked is rejected');
select throws_ok(
  $$update public.firmware_compat set repo_full_name = 'fw-test/Untracked' where id = 'pl-b'$$,
  'FW002', null, 'changing the repo to an untracked one is rejected');
select lives_ok(
  $$insert into public.firmware_compat (id, name, kind, repo_full_name, firmware_min, state, source_url, verified_at)
    values ('ok-repo', 'X', 'hen', 'FW-TEST/TRACKED', 1.00, 'works', 'https://example.org/r', current_date)$$,
  'the repo comparison ignores case');
select lives_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('no-repo', 'X', 'hen', 1.00, 'works', 'https://example.org/n', current_date)$$,
  'a repo is optional');
select lives_ok(
  $$update public.github_repos set tracked = false where full_name = 'fw-test/Tracked';
    update public.firmware_compat set notes = 'n' where id = 'pl-b';
    update public.github_repos set tracked = true where full_name = 'fw-test/Tracked'$$,
  'untracking a repo does not block edits of its entries');
delete from public.firmware_compat where id in ('ok-repo', 'no-repo');

-- anon (CA1) -------------------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('anon-x', 'X', 'hen', 1.00, 'works', 'https://example.org/x', current_date)$$,
  '42501', null, 'anon cannot insert firmware_compat');
select throws_ok($$update public.firmware_compat set name = 'x'$$, '42501', null,
  'anon cannot update firmware_compat');
select throws_ok($$delete from public.firmware_compat$$, '42501', null, 'anon cannot delete firmware_compat');
select throws_ok($$update public.firmware_info set stale_after_days = 1$$, '42501', null,
  'anon cannot update firmware_info');
select throws_ok(
  $$insert into public.firmware_signal_dismissals (entry_id, source_url, reason)
    values ('pl-a', 'https://example.org/rel1', 'x')$$,
  '42501', null, 'anon cannot insert dismissals');
select throws_ok($$select * from public.firmware_signal_dismissals$$, '42501', null,
  'anon cannot read dismissals');
select throws_ok($$delete from public.firmware_signal_dismissals$$, '42501', null,
  'anon cannot delete dismissals');
reset role;

-- authenticated, not admin (CA1) ------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('user-x', 'X', 'hen', 1.00, 'works', 'https://example.org/x', current_date)$$,
  '42501', null, 'a regular user cannot insert firmware_compat');
update public.firmware_compat set name = 'hacked';
delete from public.firmware_compat;
update public.firmware_info set stale_after_days = 1;
select throws_ok(
  $$insert into public.firmware_signal_dismissals (entry_id, source_url, reason)
    values ('pl-a', 'https://example.org/rel1', 'x')$$,
  '42501', null, 'a regular user cannot insert dismissals');
select is((select count(*)::int from public.firmware_signal_dismissals), 0, 'a regular user reads no dismissals');
reset role;
set local request.jwt.claims = '';
select is((select count(*)::int from public.firmware_compat where name = 'hacked'), 0,
  'a regular user modified nothing (RLS)');
select is((select count(*)::int from public.firmware_compat), 2, 'a regular user deleted nothing (RLS)');
select is((select stale_after_days from public.firmware_info), 30, 'firmware_info unchanged by a regular user');

-- admin (CA1) --------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.firmware_compat), 2, 'the admin reads the matrix');
insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
values ('adm-new', 'New', 'hen', 1.00, 'works', 'https://example.org/new', current_date);
update public.firmware_compat set name = 'New renamed' where id = 'adm-new';
update public.firmware_info set stale_after_days = 45;
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('adm-bad', 'X', 'hen', 1.00, 'works', 'https://pixeldrain.com/u/x', current_date)$$,
  '23514', null, 'the admin cannot save a banned source either');
select throws_ok(
  $$update public.firmware_compat set repo_full_name = 'fw-test/Untracked' where id = 'adm-new'$$,
  'FW002', null, 'the admin cannot save an untracked repo');
select throws_ok($$update public.firmware_compat set updated_at = now() where id = 'adm-new'$$,
  '42501', null, 'updated_at is not writable');
insert into public.firmware_signal_dismissals (entry_id, source_url, reason)
values ('pl-a', 'https://example.org/rel1', 'falso positivo');
select throws_ok(
  $$insert into public.firmware_signal_dismissals (entry_id, source_url, reason)
    values ('pl-a', 'https://example.org/rel2', '')$$,
  '23514', null, 'a dismissal needs a reason');
select throws_ok(
  $$insert into public.firmware_signal_dismissals (entry_id, source_url, reason)
    values ('pl-a', 'https://example.org/rel2', repeat('x', 301))$$,
  '23514', null, 'a dismissal reason is at most 300 characters');
select is((select dismissed_by from public.firmware_signal_dismissals),
  '00000000-0000-0000-0000-00000000000a'::uuid, 'dismissed_by is the admin');
delete from public.firmware_compat where id = 'adm-new';
reset role;
set local request.jwt.claims = '';

select is((select count(*)::int from public.admin_audit where table_name = 'firmware_compat'), 3,
  'insert, update and delete of firmware_compat are audited');
select is((select before ->> 'name' from public.admin_audit
            where table_name = 'firmware_compat' and action = 'update'), 'New',
  'the audit keeps the state before');
select is((select after ->> 'name' from public.admin_audit
            where table_name = 'firmware_compat' and action = 'update'), 'New renamed',
  'the audit keeps the state after');
select is((select before ->> 'stale_after_days' || '>' || (after ->> 'stale_after_days') from public.admin_audit
            where table_name = 'firmware_info'), '30>45', 'firmware_info update is audited');
select is((select row_key from public.admin_audit where table_name = 'firmware_signal_dismissals'),
  'pl-a', 'dismissals are audited with entry_id as key');

-- CA3: signals ------------------------------------------------------------------------------------
select is((select count(*)::int from public.firmware_signals), 3, 'a dismissed signal leaves the view');
select is((select count(*)::int from public.firmware_signals where entry_id = 'pl-a'), 1,
  'the other signal of the same entry stays');
set local role anon;
select is((select count(*)::int from public.firmware_signals), 3, 'anon reads the view without the dismissed signal');
select is((select count(*)::int from public.firmware_signals where source_url = 'https://example.org/rel1' and entry_id = 'pl-a'), 0,
  'anon does not see the dismissed signal');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.firmware_signals), 3, 'the admin does not see the dismissed signal');
reset role;
set local request.jwt.claims = '';

-- Re-verifying after the release removes the signals; deleting the entry removes its dismissals.
update public.firmware_compat set verified_at = current_date where id = 'pl-b';
select is((select count(*)::int from public.firmware_signals where entry_id = 'pl-b'), 0,
  'verifying after the release removes the signal');
delete from public.firmware_compat where id = 'pl-a';
select is((select count(*)::int from public.firmware_signal_dismissals), 0,
  'deleting an entry deletes its dismissals');

select * from finish();
rollback;
