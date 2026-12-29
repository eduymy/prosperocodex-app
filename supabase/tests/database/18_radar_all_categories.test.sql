-- SPEC023 / T1 — radar with every category: radar_detected, radar_verified, radar_detected_for,
-- radar_unranged, matrix without a fixed kind or a mandatory minimum (CA1, CA2).
begin;
select plan(39);

select has_column('public', 'documents', 'firmware_rules_version', 'column for the extraction rules');
select has_view('public', 'radar_detected', 'radar_detected exists');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- Fixture --------------------------------------------------------------------------------------
insert into public.repo_categories (slug, label, icon, hue, sort_order)
values ('rc-new', 'Nueva', 'star', 10, 1);

insert into public.github_repos (full_name, category, tracked, archived, latest_release_tag, latest_release_at) values
  ('rc-test/New',       'rc-new',   true,  false, 'v2', now() - interval '1 day'),
  ('rc-test/Emu',       'emulator', true,  false, 'v1', now() - interval '3 days'),
  ('rc-test/Older',     'tools',    true,  false, 'v2', now() - interval '1 day'),
  ('rc-test/Readme',    'themes',   true,  false, null, null),
  ('rc-test/None',      'network',  true,  false, 'v9', now() - interval '1 day'),
  ('rc-test/Newnone',   'rc-new',   true,  false, null, null),
  ('rc-test/Untracked', 'emulator', false, false, null, null),
  ('rc-test/Archived',  'emulator', true,  true,  null, null),
  ('rc-test/Matrix',    'emulator', true,  false, 'v3', now() - interval '2 days'),
  ('rc-test/Hen',       'hen',      true,  false, 'v1', now() - interval '3 days'),
  ('rc-test/Maxold',    'hen',      true,  false, 'v2', now() - interval '1 day');

insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, status, raw)
select 'github', e, 'https://github.com/' || e, 'd', e, now() - (age || ' days')::interval, now(),
       fmin, fmax, st::public.content_status, jsonb_build_object('tag_name', tag)
  from (values
    ('rc-test/new:release:2',       '1',  9.00,  10.00, 'active',  'v2'),
    ('rc-test/emu:release:1',       '3',  null,  13.60, 'active',  'v1'),
    ('rc-test/older:release:1',     '9',  7.00,  8.00,  'active',  'v1'),
    ('rc-test/older:release:2',     '1',  null,  null,  'active',  'v2'),
    ('rc-test/older:readme',        '1',  1.00,  2.00,  'active',  null),
    -- prerelease with a range: not a source
    ('rc-test/older:release:3',     '0',  3.00,  4.00,  'warning', 'v3-rc'),
    ('rc-test/readme:readme',       '2',  5.00,  null,  'active',  null),
    ('rc-test/none:release:1',      '1',  null,  null,  'active',  'v9'),
    ('rc-test/untracked:release:1', '1',  9.00,  10.00, 'active',  'v1'),
    ('rc-test/archived:release:1',  '1',  9.00,  10.00, 'active',  'v1'),
    ('rc-test/matrix:release:1',    '2',  9.00,  10.00, 'active',  'v3'),
    ('rc-test/hen:release:1',       '3',  9.00,  10.00, 'active',  'v1'),
    -- Maxold: the old view picks release 1 (has a minimum), the new one release 2 (maximum only)
    ('rc-test/maxold:release:1',    '9',  6.00,  7.00,  'active',  'v1'),
    ('rc-test/maxold:release:2',    '1',  null,  12.00, 'active',  'v2')
  ) as v(e, age, fmin, fmax, st, tag);

insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
values ('rc-matrix', 'Matrix', 'emulator', 'RC-TEST/matrix', null, 13.60, 'works',
        'https://example.org/m', current_date);

-- CA1: every category -----------------------------------------------------------------------------
select is((select array_agg(repo_full_name order by repo_full_name) from public.radar_detected
            where repo_full_name like 'rc-test/%'),
  array['rc-test/Emu', 'rc-test/Hen', 'rc-test/Maxold', 'rc-test/New', 'rc-test/Newnone',
        'rc-test/None', 'rc-test/Older', 'rc-test/Readme'],
  'every category; untracked, archived and matrix repos are out');
select is((select origin || ':' || kind || ':' || kind_label || ':' || kind_order || ':' || latest_release_tag
             from public.radar_detected where repo_full_name = 'rc-test/New'),
  'release:rc-new:Nueva:1:v2', 'a newly created category enters on its own');
select is((select origin from public.radar_detected where repo_full_name = 'rc-test/Newnone'), 'none',
  'without a range in a new category: unconfirmed');

-- release / README priority and from_latest_release ----------------------------------------------
select is((select origin || ':' || firmware_min || ':' || from_latest_release
             from public.radar_detected where repo_full_name = 'rc-test/Older'),
  'release:7.00:false', 'the newest stable release with a range wins over README and prerelease');
select is((select from_latest_release from public.radar_detected where repo_full_name = 'rc-test/New'),
  true, 'range of the latest release');
select is((select origin || ':' || firmware_min || ':' || (from_latest_release is null)
             from public.radar_detected where repo_full_name = 'rc-test/Readme'),
  'readme:5.00:true', 'README range: from_latest_release is null');
select is((select origin || ':' || (from_latest_release is null) || ':' || latest_release_tag
             from public.radar_detected where repo_full_name = 'rc-test/None'),
  'none:true:v9', 'no range: the latest release is still shown');

-- CA2: maximum only ------------------------------------------------------------------------------
select is((select coalesce(firmware_min::text, 'null') || ':' || firmware_max
             from public.radar_detected where repo_full_name = 'rc-test/Emu'),
  'null:13.60', 'a maximum-only range is detected');

set local role anon;
select is((select count(*)::int from public.radar_detected_for(12.00) where repo_full_name = 'rc-test/Emu'),
  1, 'up to 13.60 is valid for 12.00');
select is((select count(*)::int from public.radar_detected_for(13.60) where repo_full_name = 'rc-test/Emu'),
  1, 'up to 13.60 is valid for 13.60');
select is((select count(*)::int from public.radar_detected_for(14.00) where repo_full_name = 'rc-test/Emu'),
  0, 'up to 13.60 is not valid for 14.00');
select is((select array_agg(repo_full_name) from public.radar_detected_for(9.50)
            where repo_full_name like 'rc-test/%'),
  array['rc-test/New', 'rc-test/Maxold', 'rc-test/Hen', 'rc-test/Emu', 'rc-test/Readme'],
  'ordered by category sort_order, then newest first');
select is((select array_agg(repo_full_name) from public.radar_unranged()
            where repo_full_name like 'rc-test/%'),
  array['rc-test/Newnone', 'rc-test/None'], 'unranged repos of any category, ordered');

-- radar_verified: same rows as firmware_radar, plus category and latest release
select results_eq(
  $$select id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url,
           verified_at, notes, stale from public.radar_verified(12.00) order by id$$,
  $$select id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url,
           verified_at, notes, stale from public.firmware_radar(12.00) order by id$$,
  'radar_verified returns the entries of firmware_radar');
select is((select kind_label || ':' || kind_order || ':' || latest_release_tag
             from public.radar_verified(12.00) where id = 'rc-matrix'),
  'Emuladores:50:v3', 'with the category and the latest release (repo matched ignoring case)');
select is((select count(*)::int from public.radar_verified(14.00) where id = 'rc-matrix'), 0,
  'a matrix entry without minimum follows its maximum');

-- the old functions keep their results
select is((select array_agg(repo_full_name order by repo_full_name) from public.firmware_detected
            where repo_full_name like 'rc-test/%'),
  array['rc-test/Hen', 'rc-test/Maxold'], 'firmware_detected: only categories with radar_kind');
select is((select array_agg(repo_full_name order by repo_full_name) from public.firmware_detected_radar(9.50)
            where repo_full_name like 'rc-test/%'),
  array['rc-test/Hen'], 'firmware_detected_radar: maximum-only ranges are still ignored');
select is((select count(*)::int from public.firmware_unranged_radar() where repo_full_name like 'rc-test/%'),
  0, 'firmware_unranged_radar: new categories do not appear');

-- anon permissions
select is((select count(*)::int from public.radar_detected where repo_full_name = 'rc-test/Older'), 1,
  'anon reads radar_detected');
select throws_ok($$select raw from public.documents limit 1$$, '42501', null,
  'anon still cannot read documents.raw');
select throws_ok($$select public.admin_dismiss_detected('rc-test/None', null, 'x')$$, '42501', null,
  'anon cannot dismiss');
reset role;

-- CA2: matrix ------------------------------------------------------------------------------------
select lives_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_max, state, source_url, verified_at)
    values ('rc-newkind', 'N', 'rc-new', 13.60, 'works', 'https://example.org/n', current_date)$$,
  'any existing category, without minimum');
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, firmware_min, state, source_url, verified_at)
    values ('rc-bad', 'B', 'warez', 1.00, 'works', 'https://example.org/b', current_date)$$,
  '23503', null, 'an unknown category is rejected');
select throws_ok(
  $$insert into public.firmware_compat (id, name, kind, state, source_url, verified_at)
    values ('rc-nolimit', 'L', 'hen', 'works', 'https://example.org/l', current_date)$$,
  '23514', null, 'an entry without any limit is rejected');
delete from public.github_repos where category = 'rc-new';
select throws_ok($$delete from public.repo_categories where slug = 'rc-new'$$, '23503', null,
  'a category used by the matrix cannot be deleted');
delete from public.firmware_compat where id = 'rc-newkind';
select lives_ok($$delete from public.repo_categories where slug = 'rc-new'$$,
  'once unused it can be deleted');

-- Dismiss from either view -------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select from_latest_release from public.radar_detected where repo_full_name = 'rc-test/Maxold'),
  true, 'the admin reads radar_detected, release tag included');
select throws_ok($$select public.admin_dismiss_detected('rc-test/Emu', null, 'x')$$, 'P0002', null,
  'a pair in neither view is rejected');
select throws_ok($$select public.admin_dismiss_detected('rc-test/Emu', null, ' ')$$, '22023', null,
  'a blank reason is rejected');
select lives_ok($$select public.admin_dismiss_detected('RC-TEST/emu',
    (select document_id from public.radar_detected where repo_full_name = 'rc-test/Emu'), 'no')$$,
  'dismiss a pair only in the new view');
select lives_ok($$select public.admin_dismiss_detected('rc-test/Maxold',
    (select document_id from public.firmware_detected where repo_full_name = 'rc-test/Maxold'), 'old')$$,
  'dismiss a pair only in the old view');
select lives_ok($$select public.admin_dismiss_detected('rc-test/Hen',
    (select document_id from public.radar_detected where repo_full_name = 'rc-test/Hen'), 'both')$$,
  'dismiss a pair in both views');
select lives_ok($$select public.admin_dismiss_detected('rc-test/None', null, 'no range')$$,
  'dismiss a repo without range');
reset role;
set local request.jwt.claims = '';

select is((select array_agg(repo_full_name order by repo_full_name) from public.radar_detected
            where repo_full_name like 'rc-test/%'),
  array['rc-test/Maxold', 'rc-test/Older', 'rc-test/Readme'],
  'dismissed pairs leave the new view; another document of Maxold stays');
select is((select count(*)::int from public.firmware_detected
            where repo_full_name in ('rc-test/Hen', 'rc-test/Maxold')), 0,
  'and the old view');
select is((select count(*)::int from public.firmware_detected_dismissals
            where lower(repo_full_name) = 'rc-test/hen'), 1, 'a pair in both views is stored once');

select * from finish();
rollback;
