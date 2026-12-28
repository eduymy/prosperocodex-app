-- SPEC017 / T1 — firmware_detected, dismissals and the public radar functions (CA1, CA2, CA2b).
begin;
select plan(33);

select has_view('public', 'firmware_detected', 'firmware_detected exists');
select has_table('public', 'firmware_detected_dismissals', 'dismissals table exists');
select is((select array_agg(slug || ':' || radar_kind order by slug) from public.repo_categories
            where radar_kind is not null and slug in ('exploit', 'hen', 'payload')),
  array['exploit:exploit', 'hen:hen', 'payload:payload'], 'the seed assigns radar_kind');
select throws_ok($$update public.repo_categories set radar_kind = 'warez' where slug = 'tools'$$,
  '23514', null, 'an unknown radar_kind is rejected');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- Fixture --------------------------------------------------------------------------------------
insert into public.github_repos (full_name, category, tracked, archived) values
  ('fd-test/Hen',        'hen',     true,  false),
  ('fd-test/Untracked',  'exploit', false, false),
  ('fd-test/Archived',   'payload', true,  true),
  ('fd-test/Tools',      'tools',   true,  false),
  ('fd-test/ReadmeOnly', 'exploit', true,  false),
  ('fd-test/Both',       'payload', true,  false),
  ('fd-test/None',       'hen',     true,  false),
  ('fd-test/Verified',   'hen',     true,  false),
  ('fd-test/Deprecated', 'exploit', true,  false);

insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, status)
values
  ('github', 'fd-test/hen:release:1', 'https://github.com/fd-test/Hen/releases/1', 'v1', 'fd1',
   now() - interval '3 days', now(), 9.00, 10.01, 'active'),
  ('github', 'fd-test/untracked:release:1', 'https://github.com/fd-test/Untracked/releases/1', 'v1', 'fd2',
   now() - interval '3 days', now(), 9.00, 10.01, 'active'),
  ('github', 'fd-test/archived:release:1', 'https://github.com/fd-test/Archived/releases/1', 'v1', 'fd3',
   now() - interval '3 days', now(), 9.00, 10.01, 'active'),
  ('github', 'fd-test/tools:release:1', 'https://github.com/fd-test/Tools/releases/1', 'v1', 'fd4',
   now() - interval '3 days', now(), 9.00, 10.01, 'active'),
  -- ReadmeOnly: release without range, README with range
  ('github', 'fd-test/readmeonly:release:1', 'https://github.com/fd-test/ReadmeOnly/releases/1', 'v1', 'fd5',
   now() - interval '3 days', now(), null, null, 'active'),
  ('github', 'fd-test/readmeonly:readme', 'https://github.com/fd-test/ReadmeOnly', 'README', 'fd6',
   now() - interval '3 days', now(), 5.00, 7.55, 'active'),
  -- Both: release and README with range, the release wins
  ('github', 'fd-test/both:release:1', 'https://github.com/fd-test/Both/releases/1', 'v1', 'fd7',
   now() - interval '3 days', now(), 9.00, 9.60, 'active'),
  ('github', 'fd-test/both:readme', 'https://github.com/fd-test/Both', 'README', 'fd8',
   now() - interval '3 days', now(), 1.00, 2.00, 'active'),
  -- None: nothing declares a range
  ('github', 'fd-test/none:release:1', 'https://github.com/fd-test/None/releases/1', 'v1', 'fd9',
   now() - interval '3 days', now(), null, null, 'active'),
  ('github', 'fd-test/none:readme', 'https://github.com/fd-test/None', 'README', 'fd10',
   now() - interval '3 days', now(), null, null, 'active'),
  ('github', 'fd-test/verified:release:1', 'https://github.com/fd-test/Verified/releases/1', 'v1', 'fd11',
   now() - interval '3 days', now(), 9.00, 10.01, 'active'),
  -- Deprecated: the only range is on a deprecated release
  ('github', 'fd-test/deprecated:release:1', 'https://github.com/fd-test/Deprecated/releases/1', 'v1', 'fd12',
   now() - interval '3 days', now(), 9.00, 10.01, 'deprecated');

insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
values ('fd-verified', 'Verified', 'hen', 'FD-TEST/verified', 9.00, 10.01, 'works',
        'https://example.org/v', current_date);

-- CA1 / CA2 -------------------------------------------------------------------------------------
select is((select origin || ':' || kind || ':' || firmware_min || ':' || firmware_max
             from public.firmware_detected where repo_full_name = 'fd-test/Hen'),
  'release:hen:9.00:10.01', 'a tracked hen repo with a ranged release is detected');
select is((select array_agg(repo_full_name order by repo_full_name) from public.firmware_detected
            where repo_full_name like 'fd-test/%'),
  array['fd-test/Both', 'fd-test/Deprecated', 'fd-test/Hen', 'fd-test/None', 'fd-test/ReadmeOnly'],
  'untracked, archived, no radar_kind and with a matrix entry are out; a deprecated-only repo has no range');

-- CA2b: README and release ---------------------------------------------------------------------
select is((select origin || ':' || firmware_min || ':' || firmware_max
             from public.firmware_detected where repo_full_name = 'fd-test/ReadmeOnly'),
  'readme:5.00:7.55', 'without a ranged release the README range is used');
select is((select origin || ':' || firmware_min from public.firmware_detected
            where repo_full_name = 'fd-test/Both'),
  'release:9.00', 'a ranged release wins over the README');
select is((select origin || ':' || coalesce(firmware_min::text, 'null') || ':' || coalesce(source_url, 'null')
                  || ':' || coalesce(published_at::text, 'null') || ':' || coalesce(document_id::text, 'null')
             from public.firmware_detected where repo_full_name = 'fd-test/None'),
  'none:null:null:null:null', 'no range anywhere: origin none, everything else null');

-- public functions (anon) --------------------------------------------------------------------------
set local role anon;
select is((select array_agg(repo_full_name order by repo_full_name) from public.firmware_detected_radar(9.30)
            where repo_full_name like 'fd-test/%'),
  array['fd-test/Both', 'fd-test/Hen'], 'anon: detected radar for 9.30 (README range of ReadmeOnly does not cover it)');
select is((select array_agg(repo_full_name order by repo_full_name) from public.firmware_detected_radar(6.00)
            where repo_full_name like 'fd-test/%'),
  array['fd-test/ReadmeOnly'], 'anon: detected radar for 6.00 uses the README range');
select is((select count(*)::int from public.firmware_detected_radar(13.00) where repo_full_name like 'fd-test/%'),
  0, 'nothing is valid for 13.00');
select is((select array_agg(repo_full_name) from public.firmware_unranged_radar()
            where repo_full_name like 'fd-test/%'),
  array['fd-test/Deprecated', 'fd-test/None'], 'anon: repos without range');
select throws_ok($$select * from public.firmware_detected_dismissals$$, '42501', null,
  'anon cannot read the dismissals');
select throws_ok($$select public.admin_dismiss_detected('fd-test/None', null, 'x')$$, '42501', null,
  'anon cannot dismiss');
reset role;

-- firmware_radar is intact: only matrix entries -------------------------------------------------------
select is((select count(*)::int from public.firmware_radar(9.30) where repo_full_name ilike 'fd-test/%' and id <> 'fd-verified'),
  0, 'firmware_radar does not return detected repos');
select is((select count(*)::int from information_schema.columns
            where table_schema = 'public' and table_name = 'firmware_compat'), 11,
  'firmware_compat is unchanged');

-- permissions: non admin ------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$select public.admin_dismiss_detected('fd-test/None', null, 'x')$$, '42501', null,
  'a regular user cannot dismiss');
select is((select count(*)::int from public.firmware_detected_dismissals), 0,
  'a regular user sees no dismissals');
reset role;
set local request.jwt.claims = '';

-- admin --------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.firmware_detected where repo_full_name = 'fd-test/Hen'), 1,
  'the admin reads the view');
select throws_ok($$select public.admin_dismiss_detected('fd-test/Hen', null, '  ')$$, '22023', null,
  'a blank reason is rejected');
select throws_ok($$select public.admin_dismiss_detected('fd-test/Hen', null, null)$$, '22023', null,
  'a null reason is rejected');
select throws_ok($$select public.admin_dismiss_detected('fd-test/Hen', null, 'x')$$, 'P0002', null,
  'a combination not in the view is rejected (Hen has a document, not null)');
select throws_ok($$select public.admin_dismiss_detected('fd-test/Verified', null, 'x')$$, 'P0002', null,
  'a repo not in the view is rejected');
select lives_ok($$select public.admin_dismiss_detected('FD-TEST/hen',
    (select document_id from public.firmware_detected where repo_full_name = 'fd-test/Hen'), ' not it ')$$,
  'the admin dismisses a release');
select lives_ok($$select public.admin_dismiss_detected('fd-test/None', null, 'no range')$$,
  'the admin dismisses a repo without range');
reset role;
set local request.jwt.claims = '';

-- CA1: gone after the dismissal; CA2b: gone from the unranged list --------------------------------------
select is((select count(*)::int from public.firmware_detected where repo_full_name = 'fd-test/Hen'), 0,
  'a dismissed release no longer shows');
select is((select count(*)::int from public.firmware_unranged_radar() where repo_full_name = 'fd-test/None'), 0,
  'a dismissed repo without range no longer shows');
select is((select reason from public.firmware_detected_dismissals where lower(repo_full_name) = 'fd-test/hen'),
  'not it', 'the reason is stored trimmed');
select is((select count(*)::int from public.admin_audit
            where table_name = 'firmware_detected_dismissals' and after ->> 'reason' = 'not it'
              and user_id = '00000000-0000-0000-0000-00000000000a'), 1, 'the dismissal is audited');

-- CA1: a newer release brings it back; a range on the README brings back the no-range repo -----------------
insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, status)
values ('github', 'fd-test/hen:release:2', 'https://github.com/fd-test/Hen/releases/2', 'v2', 'fd13',
        now(), now(), 10.00, null, 'active');
select is((select firmware_min || ':' || source_url from public.firmware_detected
            where repo_full_name = 'fd-test/Hen'),
  '10.00:https://github.com/fd-test/Hen/releases/2', 'a new release proposes the repo again');
update public.documents set firmware_min = 3.00, firmware_max = 4.00 where external_id = 'fd-test/none:readme';
select is((select origin from public.firmware_detected where repo_full_name = 'fd-test/None'), 'readme',
  'a range appearing later is another key and proposes the repo again');

-- CA1: a matrix entry removes it -------------------------------------------------------------------------
insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
values ('fd-hen', 'Hen', 'hen', 'FD-test/hen', 10.00, null, 'works', 'https://example.org/h', current_date);
select is((select count(*)::int from public.firmware_detected where repo_full_name = 'fd-test/Hen'), 0,
  'a firmware_compat entry (any case) removes it');

select * from finish();
rollback;
