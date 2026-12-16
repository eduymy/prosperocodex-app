-- SPEC006 / T1–T4 — admin role, audit log, review functions, triggers, legal list and RLS
-- (CA1, CA2, CA3).
begin;
select plan(37);

-- Fixture (rolled back) ----------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

delete from public.github_candidates where full_name in ('Cand/One', 'Cand/Two', 'Cand/Three');
insert into public.github_candidates (id, full_name, description, html_url, stars) values
  ('10000000-0000-0000-0000-000000000001', 'Cand/One', 'One', 'https://github.com/Cand/One', 50),
  ('10000000-0000-0000-0000-000000000002', 'Cand/Two', 'Two', 'https://github.com/Cand/Two', 5),
  ('10000000-0000-0000-0000-000000000003', 'Cand/Three', 'Three', 'https://github.com/Cand/Three', 1);

insert into public.catalog_sources (id, kind, name, repo, path, review_note)
values ('test-cat', 'prosperostore', 'Test', 'owner/catalog', 'apps', 'n')
on conflict (id) do nothing;
update public.catalog_sources set last_sha = 'abc' where id = 'test-cat';
insert into public.catalog_apps (source_id, app_key, name, raw) values ('test-cat', 'APP1', 'App', '{}');

insert into public.youtube_channels (channel_id, handle, name, uploads_playlist_id, review_note)
values ('UC-test', '@testchan', 'Test', 'UU-test', 'n');
insert into public.documents (source_kind, external_id, source_url, title, content, content_hash,
                              published_at, last_verified_at, status, raw)
values ('youtube', 'vid-test', 'https://www.youtube.com/watch?v=vid-test', 'T', 'T', 'h',
        now(), now(), 'active', '{"channelId": "UC-test"}');

-- Schema ---------------------------------------------------------------------------------------
select has_table('public', 'admin_users', 'admin_users exists');
select has_table('public', 'admin_audit', 'admin_audit exists');
select has_table('public', 'github_topic_groups', 'github_topic_groups exists');
select has_table('public', 'youtube_channel_requests', 'youtube_channel_requests exists');
select is((select count(*)::int from public.github_topic_groups), 6, 'discovery groups imported from the YAML');
select is((select min_stars from public.github_discovery_settings), 10, 'discovery settings imported');

-- Legal list and formats (CA3) -----------------------------------------------------------------
select is(public.banned_domain('https://www.mediafire.com/file/x'), 'mediafire.com', 'subdomain of a banned domain');
select is(public.banned_domain('https://MEGA.nz/folder/x'), 'mega.nz', 'case-insensitive');
select is(public.banned_domain('https://github.com/a/b'), null, 'github is fine');
select is(public.banned_domain('https://notmega.nz/x'), null, 'suffix without dot is not banned');
select throws_ok(
  $$insert into public.alerts (dedupe_key, type, origin, title, source_name, source_url, published_at, expires_at)
    values ('x', 'release', 'github', 't', 's', 'https://mega.nz/file/x', now(), now() + interval '1 day')$$,
  '23514', null, 'an alert linking a banned domain is rejected');
select throws_ok(
  $$update public.catalog_sources set repo = 'https://mega.nz/x' where id = 'test-cat'$$,
  '23514', null, 'catalog repo must be owner/name');
select throws_ok(
  $$update public.catalog_sources set path = 'apps/../secret' where id = 'test-cat'$$,
  '23514', null, 'catalog path cannot contain ..');

-- Triggers (CA3) -------------------------------------------------------------------------------
update public.catalog_sources set name = 'Renamed' where id = 'test-cat';
select is((select count(*)::int from public.catalog_apps where source_id = 'test-cat'), 1,
  'renaming a catalog keeps its apps');
update public.catalog_sources set path = 'apps2' where id = 'test-cat';
select is((select count(*)::int from public.catalog_apps where source_id = 'test-cat'), 0,
  'changing the path removes the apps');
select is((select last_sha from public.catalog_sources where id = 'test-cat'), null,
  'changing the path clears last_sha');

-- anon (CA1) -----------------------------------------------------------------------------------
set local role anon;
select throws_ok($$update public.score_settings set trend_window_days = 3$$, '42501', null,
  'anon cannot update score_settings');
select throws_ok($$insert into public.github_topic_groups (name, topics) values ('x', array['ps5'])$$,
  '42501', null, 'anon cannot insert discovery groups');
select throws_ok($$select * from public.admin_audit$$, '42501', null, 'anon cannot read the audit log');
select throws_ok($$select public.admin_approve_candidate('10000000-0000-0000-0000-000000000001', 'hen')$$,
  '42501', null, 'anon cannot approve candidates');
reset role;

-- authenticated, not admin (CA1) --------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is(public.is_admin(), false, 'a regular user is not admin');
update public.score_settings set trend_window_days = 3;
select is((select count(*)::int from public.score_settings), 0, 'a regular user sees no settings rows (RLS)');
select is((select count(*)::int from public.admin_audit), 0, 'a regular user reads no audit rows');
select throws_ok($$select public.admin_approve_candidate('10000000-0000-0000-0000-000000000001', 'hen')$$,
  '42501', null, 'a regular user cannot approve candidates');
select throws_ok($$insert into public.github_topic_groups (name, topics) values ('x', array['ps5'])$$,
  '42501', null, 'a regular user cannot insert discovery groups');
reset role;
select is((select trend_window_days from public.score_settings), 7, 'score_settings unchanged by the regular user');

-- admin (CA1, CA2, CA3) -----------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is(public.is_admin(), true, 'the admin is admin');
update public.score_settings set trend_window_days = 14;
update public.score_settings set trend_window_days = 14; -- no-op: not audited
select lives_ok($$select public.admin_approve_candidate('10000000-0000-0000-0000-000000000001', 'hen')$$,
  'the admin approves a candidate');
select is(public.admin_ignore_candidates(array['10000000-0000-0000-0000-000000000002'::uuid,
                                               '10000000-0000-0000-0000-000000000003'::uuid], 'off-topic'),
  2, 'the admin ignores candidates in bulk');
select throws_ok($$select public.admin_ignore_candidates(array['10000000-0000-0000-0000-000000000002'::uuid], ' ')$$,
  '22023', null, 'ignoring requires a reason');
delete from public.youtube_channels where channel_id = 'UC-test';
select throws_ok($$delete from public.admin_audit$$, '42501', null, 'the admin cannot delete the audit log');
reset role;

select is((select trend_window_days from public.score_settings), 14, 'the admin changed score_settings');
select ok((select tracked and category = 'hen' from public.github_repos where full_name = 'Cand/One'),
  'approving creates the tracked repo');
select is((select state || ':' || coalesce(ignored_reason, '') from public.github_candidates
           where full_name = 'Cand/Two'), 'ignored:off-topic', 'ignoring stores the reason');
select is((select count(*)::int from public.documents where external_id = 'vid-test'), 0,
  'removing a channel removes its videos');
select is(
  (select count(*)::int from public.admin_audit
    where table_name = 'score_settings'
      and before ->> 'trend_window_days' = '7' and after ->> 'trend_window_days' = '14'
      and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'one audit row with before/after (the no-op update is not audited)');

-- worker change: no audit
set local request.jwt.claims = ''; -- a worker session has no JWT
update public.score_settings set trend_window_days = 7;
select is(
  (select count(*)::int from public.admin_audit
    where table_name = 'score_settings'
      and before ->> 'trend_window_days' = '14' and after ->> 'trend_window_days' = '7'),
  0, 'changes without auth.uid() (workers) are not audited');

select * from finish();
rollback;
