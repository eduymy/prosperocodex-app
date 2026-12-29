-- SPEC004 / T1–T2 — firmware_compat, firmware_info, firmware_radar and firmware_signals (CA3–CA6).
begin;
select plan(24);

select has_table('public', 'firmware_compat', 'firmware_compat exists');
select has_table('public', 'firmware_info', 'firmware_info exists');
select has_function('public', 'firmware_radar', array['numeric'], 'firmware_radar(numeric) exists');
select has_view('public', 'firmware_signals', 'firmware_signals exists');

-- Constraints --------------------------------------------------------------------------------
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('x', 'X', 'warez', 1.00, 'works', 'https://example.org', current_date)$$,
  '23503', null, 'unknown kind is rejected (FK to repo_categories)');
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, firmware_max, state, source_url, verified_at)
    values ('x', 'X', 'hen', 5.00, 4.00, 'works', 'https://example.org', current_date)$$,
  '23514', null, 'min > max is rejected');
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('x', 'X', 'hen', 1.00, 'works', 'http://example.org', current_date)$$,
  '23514', null, 'non-https source is rejected');
select throws_ok(
  $$insert into public.firmware_info (id, latest_firmware, latest_source_url, latest_verified_at, stale_after_days)
    values (2, 14.00, 'https://example.org', current_date, 30)$$,
  '23514', null, 'firmware_info accepts a single row');

-- Fixture (rolled back) ----------------------------------------------------------------------
delete from public.firmware_compat;
delete from public.firmware_info;
insert into public.firmware_info (latest_firmware, latest_source_url, latest_verified_at, stale_after_days)
values (14.00, 'https://example.org/latest', current_date, 30);

-- SPEC011: a matrix entry's repo must be tracked.
insert into public.github_repos (full_name, category, tracked) values ('pc-test/Repo', 'payload', true);

insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
values
  ('ex-closed', 'Exploit A', 'exploit', null, 7.00, 13.60, 'works', 'https://example.org/a', current_date),
  ('hen-open', 'HEN B', 'hen', null, 10.00, null, 'works', 'https://example.org/b', current_date - 40),
  ('pl-old', 'Payload Old', 'payload', null, 1.00, 4.51, 'patched', 'https://example.org/o', current_date),
  ('pl-repo', 'Payload Repo', 'payload', 'pc-test/Repo', 1.00, 13.60, 'works', 'https://example.org/r', current_date - 10);

insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at, firmware_min, firmware_max)
values
  -- after verification, wider range → signal
  ('github', 'pc-test/repo:release:1', 'https://example.org/rel1', 'v2.0', 'h1', now() - interval '2 days', now(), 1.00, 14.00),
  -- before verification → ignored
  ('github', 'pc-test/repo:release:2', 'https://example.org/rel2', 'v1.0', 'h2', now() - interval '20 days', now(), 1.00, 14.00),
  -- same range as the matrix → ignored
  ('github', 'pc-test/repo:release:3', 'https://example.org/rel3', 'v1.9', 'h3', now() - interval '1 day', now(), 1.00, 13.60),
  -- README, not a release → ignored
  ('github', 'pc-test/repo:readme', 'https://example.org/readme', 'README', 'h4', now() - interval '1 day', now(), 1.00, 15.00);

-- CA3: radar ------------------------------------------------------------------------------------
select results_eq($$select id from public.firmware_radar(13.60)$$,
  $$values ('ex-closed'), ('hen-open'), ('pl-repo')$$, '13.60: grouped exploit, hen, payload');
select results_eq($$select id from public.firmware_radar(7.00)$$,
  $$values ('ex-closed'), ('pl-repo')$$, '7.00: lower bound included');
select results_eq($$select id from public.firmware_radar(4.51)$$,
  $$values ('pl-repo'), ('pl-old')$$, '4.51: upper bound included, patched last');
select results_eq($$select id from public.firmware_radar(13.61)$$,
  $$values ('hen-open')$$, '13.61: only the open range');
select results_eq($$select id from public.firmware_radar(14.00)$$,
  $$values ('hen-open')$$, '14.00: open range up to the latest firmware');
select is_empty($$select id from public.firmware_radar(14.01)$$, 'beyond the latest firmware: nothing');

-- CA4: stale -------------------------------------------------------------------------------------
select is((select stale from public.firmware_radar(13.60) where id = 'hen-open'), true, 'verified 40 days ago is stale');
select is((select stale from public.firmware_radar(13.60) where id = 'pl-repo'), false, 'verified 10 days ago is fresh');

-- CA5: signals -----------------------------------------------------------------------------------
select is((select count(*)::int from public.firmware_signals), 1, 'only one signal');
select results_eq($$select entry_id, title, firmware_max from public.firmware_signals$$,
  $$values ('pl-repo', 'v2.0', 14.00::numeric(5,2))$$, 'signal is the newer release with a different range');

-- CA6: access control ---------------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from public.firmware_compat), 4, 'anon reads firmware_compat');
select is((select count(*)::int from public.firmware_info), 1, 'anon reads firmware_info');
select is((select count(*)::int from public.firmware_radar(13.60)), 3, 'anon runs firmware_radar');
select is((select count(*)::int from public.firmware_signals), 1, 'anon reads firmware_signals');
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('y', 'Y', 'hen', 1.00, 'works', 'https://example.org', current_date)$$,
  '42501', null, 'anon cannot insert firmware_compat');
select throws_ok($$update public.firmware_info set stale_after_days = 1$$, '42501', null,
  'anon cannot update firmware_info');
reset role;

select * from finish();
rollback;
