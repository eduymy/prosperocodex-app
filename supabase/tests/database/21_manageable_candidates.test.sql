-- SPEC030 / T1 — queue rules, automatic following, batches and radar (CA1, CA2, CA3, CA5).
begin;
select plan(66);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- Independent of what the local database holds (everything is rolled back).
update public.github_discovery_settings set queue_min_stars = 50 where id = 1;
update public.catalog_sources set enabled = false;
create temp table radar_before on commit drop as select count(*)::int as n from public.radar_unranged();

-- current repos ---------------------------------------------------------------------------------
insert into public.github_repos (full_name, category, tracked) values
  ('mc-test/Manual', 'tools', true), ('mc-test/Dropped', 'tools', false);
select is((select origin || ':' || (followed_at is not null) from public.github_repos
            where full_name = 'mc-test/Manual'), 'manual:true', 'a repo added as before is manual, with a date');

-- queue rules (CA2) -------------------------------------------------------------------------------
insert into public.github_candidates (id, full_name, description, stars, sensitive) values
  ('40000000-0000-0000-0000-000000000001', 'mc-test/s49', 'a tool', 49, false),
  ('40000000-0000-0000-0000-000000000002', 'mc-test/s50', 'a tool', 50, false),
  ('40000000-0000-0000-0000-000000000003', 'mc-test/lure', 'PS5 Jailbreak 2026 Pre-Configured  Environment', 900, false),
  ('40000000-0000-0000-0000-000000000004', 'mc-test/nostars', null, null, false),
  ('40000000-0000-0000-0000-000000000005', 'mc-test/topic-sensitive', 'dumper', 3, true);
insert into public.github_candidates (full_name, state, stars) values
  ('mc-test/done', 'approved', 1), ('mc-test/no', 'ignored', 1);

select lives_ok($$select * from public.recompute_candidate_queue()$$, 'the worker recomputes the queue');
select results_eq(
  $$select full_name, state, held_reason from public.github_candidates
     where full_name like 'mc-test/%' order by full_name collate "C"$$,
  $$values ('mc-test/done', 'approved', null), ('mc-test/lure', 'held', 'lure'),
           ('mc-test/no', 'ignored', null), ('mc-test/nostars', 'held', 'unknown'),
           ('mc-test/s49', 'held', 'stars'), ('mc-test/s50', 'pending', null),
           ('mc-test/topic-sensitive', 'held', 'stars')$$,
  '49 waits, 50 enters, lures and unknown stars wait, decided ones stay');
select is((select queued + held from public.recompute_candidate_queue()), 0, 'a second run moves nothing');

-- settings: permissions, validation, recompute ------------------------------------------------------
set local role anon;
select throws_ok($$select public.recompute_candidate_queue()$$, '42501', null, 'anon cannot recompute');
select throws_ok($$select public.follow_catalog_apps()$$, '42501', null, 'anon cannot follow');
select throws_ok($$select public.admin_approve_batch('[]')$$, '42501', null, 'anon cannot approve in bulk');
select throws_ok($$select public.admin_ignore_batch(array[]::uuid[], 'x')$$, '42501', null, 'anon cannot ignore in bulk');
select throws_ok($$select public.admin_undo_batch(gen_random_uuid())$$, '42501', null, 'anon cannot undo');
select throws_ok($$select * from public.candidate_batches$$, '42501', null, 'anon cannot read batches');
select throws_ok($$select * from public.catalog_category_map$$, '42501', null, 'anon cannot read the category map');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select throws_ok($$select public.recompute_candidate_queue()$$, '42501', null, 'a user cannot recompute');
select throws_ok($$select public.follow_catalog_apps()$$, '42501', null, 'a user cannot follow');
select throws_ok($$select public.admin_approve_batch('[]')$$, '42501', null, 'a user cannot approve in bulk');
select throws_ok($$select public.admin_ignore_batch(array['40000000-0000-0000-0000-000000000002'::uuid], 'x')$$,
  '42501', null, 'a user cannot ignore in bulk');
select throws_ok($$select public.admin_undo_batch(gen_random_uuid())$$, '42501', null, 'a user cannot undo');
select is_empty($$update public.github_discovery_settings set queue_min_stars = 0 returning 1$$,
  'a user cannot change the settings');
select is_empty($$select * from public.catalog_category_map$$, 'a user sees no category map');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok($$update public.github_discovery_settings set lure_phrases = array['!!!']$$, '23514', null,
  'a term that would match anything is rejected');
select throws_ok($$update public.github_discovery_settings set sensitive_terms = array['ab']$$, '23514', null,
  'a two letter term is rejected');
select throws_ok($$update public.github_discovery_settings set queue_min_stars = -1$$, '23514', null,
  'the minimum cannot be negative');
select lives_ok($$update public.github_discovery_settings set queue_min_stars = 49$$, 'the admin lowers the minimum');
select is((select state from public.github_candidates where full_name = 'mc-test/s49'), 'pending',
  'lowering the minimum brings it back to the queue');
select ok(exists (select 1 from public.admin_audit where table_name = 'github_discovery_settings'
                   and after ->> 'queue_min_stars' = '49'), 'the setting change is audited');
select lives_ok($$update public.github_discovery_settings set queue_min_stars = 50$$, 'and raises it again');
reset role;
set local request.jwt.claims = '';

-- automatic following (CA1) ---------------------------------------------------------------------------
insert into public.catalog_sources (id, kind, name, repo, path, review_note)
values ('mc-cat', 'prosperostore', 'MC', 'mc-test/catalog', 'apps', 'n');
insert into public.catalog_apps (source_id, app_key, name, category, description, source_repo, raw)
select 'mc-cat', k, n, c, d, 'https://github.com/mc-test/' || r, '{}'
  from (values
    ('A1', 'Port', 'console-ports', 'a port', 'port'),
    ('A2', 'Emu', 'emulators', 'an emulator', 'emu'),
    ('A3', 'Misc', 'something-new', 'misc', 'misc'),
    ('A4', 'Shop', 'store', 'apps', 'shop-app'),
    ('A5', 'Deb', 'utilities', 'Your Real-Debrid cloud', 'deb'),
    ('A6', 'Bait', 'utilities', 'pre-configured environment', 'bait'),
    ('A7', 'No', 'utilities', 'x', 'no'),
    ('A8', 'Dropped', 'utilities', 'x', 'Dropped'),
    ('A9', 'Held', 'utilities', 'few stars', 's49.git')
  ) as v(k, n, c, d, r);

create temp table followed on commit drop as select * from public.follow_catalog_apps();
select results_eq(
  $$select full_name, result from followed order by full_name collate "C"$$,
  $$values ('mc-test/Dropped', 'unfollowed'), ('mc-test/bait', 'held_lure'), ('mc-test/deb', 'queued_sensitive'),
           ('mc-test/emu', 'followed'), ('mc-test/misc', 'followed'), ('mc-test/no', 'ignored'),
           ('mc-test/port', 'followed'), ('mc-test/s49', 'followed'), ('mc-test/shop-app', 'queued_sensitive')$$,
  'each app gets its outcome');
select results_eq(
  $$select full_name, category, origin from public.github_repos
     where origin = 'catalog' and full_name like 'mc-test/%' order by full_name collate "C"$$,
  $$values ('mc-test/emu', 'emulator', 'catalog'), ('mc-test/misc', 'tools', 'catalog'),
           ('mc-test/port', 'games', 'catalog'), ('mc-test/s49', 'tools', 'catalog')$$,
  'followed with the category of the catalog');
select is((select state from public.github_candidates where full_name = 'mc-test/s49'), 'approved',
  'a held candidate of the catalog is followed and leaves the list');
select is((select public.recompute_candidate_queue()), row(0, 0), 'recompute leaves the exceptions');
select is((select state || ':' || sensitive || ':' || catalog_exception from public.github_candidates
            where full_name = 'mc-test/deb'), 'pending:true:true', 'a download app is queued without minimum');
select is((select count(*)::int from public.follow_catalog_apps() where result = 'followed'), 0,
  'a second run follows nothing');

-- a lure of the catalog stays on hold whatever GitHub says, and beats a clean app of the same repo
insert into public.github_candidates (full_name, description, stars) values ('mc-test/twice', 'a clean text', 80);
insert into public.catalog_apps (source_id, app_key, name, category, description, source_repo, raw) values
  ('mc-cat', 'B1', 'Clean', 'utilities', 'a clean text', 'https://github.com/mc-test/twice', '{}'),
  ('mc-cat', 'B2', 'Bait', 'utilities', 'Pre-configured environment', 'https://github.com/mc-test/twice', '{}');
select results_eq($$select distinct result from public.follow_catalog_apps() where full_name = 'mc-test/twice'$$,
  $$values ('held_lure')$$, 'no app of a repo with a lure is followed');
select lives_ok($$select * from public.recompute_candidate_queue()$$, 'recompute');
select is((select state || ':' || held_reason from public.github_candidates where full_name = 'mc-test/twice'),
  'held:lure', 'and the rules keep it on hold');

-- sparklines: one snapshot per day, the last one
insert into public.github_repo_snapshots (repo_id, captured_at, stars, forks, commits_30d, releases_count)
select r.id, date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' - v.ago, v.stars, 0, 0, 0
  from public.github_repos r, (values (interval '30 hours', 1), (interval '26 hours', 2), (interval '2 hours', 3),
                                      (interval '40 days', 9)) as v(ago, stars)
 where r.full_name = 'mc-test/port';
set local role anon;
select is((select jsonb_agg(e -> 'stars') from jsonb_array_elements(public.repo_daily_snapshots(7)) e
            where e ->> 'full_name' = 'mc-test/port'), '[2, 3]'::jsonb, 'the last snapshot of each day in the window');
select is((select count(*)::int from jsonb_array_elements(public.repo_daily_snapshots(60)) e
            where e ->> 'full_name' = 'mc-test/port'), 3, 'a longer window reaches further');
reset role;

-- the admin stops following a catalog repo (D10)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok($$update public.github_repos set tracked = false where full_name = 'mc-test/emu'$$,
  'the admin stops following it');
reset role;
set local request.jwt.claims = '';
select is((select result from public.follow_catalog_apps() where full_name = 'mc-test/emu'), 'unfollowed',
  'it does not come back');
select is((select tracked from public.github_repos where full_name = 'mc-test/emu'), false, 'still untracked');

-- radar (CA5) -----------------------------------------------------------------------------------------
select is((select count(*)::int from public.radar_unranged() where repo_full_name in
            ('mc-test/port', 'mc-test/misc', 'mc-test/s49')), 0, 'catalog repos without a range are left out');
select is((select count(*)::int from public.radar_unranged()), (select n + 1 from radar_before),
  'only the manual repo adds to the unconfirmed list');
insert into public.documents (source_kind, external_id, source_url, title, content, content_hash,
                              published_at, last_verified_at, status, firmware_min, raw)
values ('github', 'mc-test/port:readme', 'https://github.com/mc-test/port', 'r', 'r', 'h', now(), now(),
        'active', 7.00, '{}');
set local role anon;
select is((select origin from public.radar_detected_for(7.00) where repo_full_name = 'mc-test/port'), 'readme',
  'a catalog repo that declares firmware is detected, also for anon');
select throws_ok($$select followed_at from public.github_repos$$, '42501', null, 'anon does not read the new dates');
reset role;

-- batches (CA3) ----------------------------------------------------------------------------------------
insert into public.github_candidates (id, full_name, stars) values
  ('40000000-0000-0000-0000-000000000011', 'mc-test/b1', 100),
  ('40000000-0000-0000-0000-000000000012', 'mc-test/b2', 100),
  ('40000000-0000-0000-0000-000000000013', 'mc-test/b3', 100),
  ('40000000-0000-0000-0000-000000000014', 'mc-test/b4', 100);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select throws_ok($$select public.admin_approve_batch('{}')$$, '22023', null, 'items must be an array');
select throws_ok($$select public.admin_approve_batch('[{"id":"nope"}]')$$, '22023', null, 'ids must be uuids');
select throws_ok($$select public.admin_ignore_batch(array['40000000-0000-0000-0000-000000000014'::uuid], ' ')$$,
  '22023', null, 'ignoring needs a reason');

create temp table approved on commit drop as select * from public.admin_approve_batch($$[
  {"id":"40000000-0000-0000-0000-000000000011","category":"games"},
  {"id":"40000000-0000-0000-0000-000000000012","category":"emulator"},
  {"id":"40000000-0000-0000-0000-000000000001","category":"tools"},
  {"id":"40000000-0000-0000-0000-000000000005","category":"tools"},
  {"id":"40000000-0000-0000-0000-000000000013","category":"nope"},
  {"id":"40000000-0000-0000-0000-0000000000ff","category":"tools"},
  {"id":"40000000-0000-0000-0000-000000000002","category":"tools"}
]$$::jsonb);
select results_eq(
  $$select result from approved$$,
  $$values ('approved'), ('approved'), ('already_resolved'), ('sensitive'), ('invalid_category'), ('not_found'),
           ('approved')$$,
  'one result per item, in order; a bad one does not stop the rest');
select is((select count(distinct batch_id)::int from approved), 1, 'one batch');
select results_eq(
  $$select full_name, category, origin from public.github_repos
     where full_name in ('mc-test/b1', 'mc-test/b2') order by full_name$$,
  $$values ('mc-test/b1', 'games', 'candidate'), ('mc-test/b2', 'emulator', 'candidate')$$,
  'each one with its category');
select is((select count(*)::int from public.admin_audit where table_name = 'github_candidates'
            and after ->> 'full_name' = 'mc-test/b1' and after ->> 'state' = 'approved'), 1, 'audited');
select is((select result from public.admin_approve_batch(
  '[{"id":"40000000-0000-0000-0000-000000000011","category":"tools"}]')), 'already_resolved',
  'already resolved');
select results_eq(
  $$select result, batch_id is null from public.admin_ignore_batch(
      array['40000000-0000-0000-0000-000000000005'::uuid, '40000000-0000-0000-0000-000000000011'], 'no')$$,
  $$values ('sensitive', true), ('already_resolved', true)$$,
  'bulk ignore refuses sensitive ones and opens no empty batch');

-- someone else decides b2 before the undo
select public.admin_unapprove_candidate('40000000-0000-0000-0000-000000000012', 'changed my mind');
select results_eq(
  $$select full_name, result from public.admin_undo_batch((select batch_id from approved limit 1))
     order by full_name$$,
  $$values ('mc-test/b1', 'reopened'), ('mc-test/b2', 'changed'), ('mc-test/s50', 'reopened')$$,
  'undo reopens what nobody touched since');
select throws_ok($$select public.admin_undo_batch((select batch_id from approved limit 1))$$, '55000', null,
  'a batch is undone once');
select throws_ok($$select public.admin_undo_batch(gen_random_uuid())$$, 'P0002', null, 'unknown batch');
select is((select state from public.github_candidates where full_name = 'mc-test/b1'), 'pending', 'b1 is back');
select is((select tracked from public.github_repos where full_name = 'mc-test/b1'), false,
  'and its repo is not followed');
-- s49 was approved by the catalog, so the batch left it alone: its repo stays followed.
select is((select origin || ':' || tracked from public.github_repos where full_name = 'mc-test/s49'),
  'catalog:true', 'the catalog repo is untouched');

create temp table ignored on commit drop as select * from public.admin_ignore_batch(
  array['40000000-0000-0000-0000-000000000013'::uuid, '40000000-0000-0000-0000-000000000004'], ' duplicate ');
select results_eq($$select result from ignored$$, $$values ('ignored'), ('ignored')$$,
  'pending and held can be ignored in bulk');
select is((select ignored_reason from public.github_candidates where full_name = 'mc-test/nostars'), 'duplicate',
  'with the reason');
select lives_ok($$select * from public.admin_undo_batch((select batch_id from ignored limit 1))$$, 'undo ignore');
select results_eq(
  $$select state, held_reason from public.github_candidates
     where full_name in ('mc-test/b3', 'mc-test/nostars') order by full_name$$,
  $$values ('pending', null), ('held', 'unknown')$$, 'each one goes back where it was');

-- the old single approval still works on a held candidate
select lives_ok($$select public.admin_approve_candidate('40000000-0000-0000-0000-000000000004', 'tools')$$,
  'a held candidate can be approved');
select is((select state || ':' || coalesce(held_reason, '-') from public.github_candidates
            where full_name = 'mc-test/nostars'), 'approved:-', 'and loses its reason');
-- a held sensitive candidate, which no batch takes, can be ignored on its own
select is((select public.admin_ignore_candidates(array_agg(id), 'games') from public.github_candidates
            where full_name = 'mc-test/topic-sensitive' and state = 'held'), 1, 'a held one can be ignored');
select is((select state || ':' || coalesce(held_reason, '-') from public.github_candidates
            where full_name = 'mc-test/topic-sensitive'), 'ignored:-', 'and loses its reason too');
reset role;

select * from finish();
rollback;
