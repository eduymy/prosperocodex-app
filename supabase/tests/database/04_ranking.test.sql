-- SPEC003 / T1–T2 — score_settings and app_ranking (CA1–CA7).
begin;
select plan(31);

-- CA1: settings constraints ------------------------------------------------------------
select is((select count(*)::int from public.score_settings), 1, 'score_settings has the initial row');
select results_eq(
  $$select w_stars, w_commits, w_recency, recency_half_life_days, fallback_factor, trend_window_days
    from public.score_settings$$,
  $$values (0.30::numeric, 0.40::numeric, 0.30::numeric, 30::numeric, 0.50::numeric, 7)$$,
  'initial settings match the spec');
select throws_ok(
  $$insert into public.score_settings (id, w_stars, w_commits, w_recency, recency_half_life_days, fallback_factor, trend_window_days)
    values (2, 0.3, 0.4, 0.3, 30, 0.5, 7)$$,
  '23514', null, 'a second row is rejected');
select throws_ok($$update public.score_settings set w_stars = 0.40$$,
  '23514', null, 'weights that do not sum 1 are rejected');
select throws_ok($$update public.score_settings set w_stars = -0.10, w_commits = 0.80$$,
  '23514', null, 'negative weights are rejected');
select throws_ok($$update public.score_settings set recency_half_life_days = 0$$,
  '23514', null, 'half-life must be positive');
select throws_ok($$update public.score_settings set fallback_factor = 1.5$$,
  '23514', null, 'fallback_factor above 1 is rejected');

-- Fixture: isolated from local data (rolled back at the end) ---------------------------
-- Maxima over non-archived repos: ln(1+99) for both stars and commits.
--   a: stars_n 1,   commits_n 0.5, recency 1 (release now)       → 100·(.3+.2+.3)   = 80.0
--   b: stars_n 0.5, commits_n 1,   recency 0.5 (release 30 d)    → 100·(.15+.4+.15) = 70.0
--   c: 0, 0, recency 0.5·0.5 (no release, commit 30 d)           → 7.5
--   d: 0, 0, no release nor commit                               → 0.0
--   e: archived with huge metrics, must not move the maxima; f: not tracked.
delete from public.github_repos;
insert into public.github_repos
  (id, full_name, category, stars, commits_30d, latest_release_at, last_commit_at, archived, tracked)
values
  ('00000000-0000-0000-0000-0000000000a1', 'test/a', 'emulator', 99, 9, now(), now(), false, true),
  ('00000000-0000-0000-0000-0000000000b1', 'test/b', 'emulator', 9, 99, now() - interval '30 days', now(), false, true),
  ('00000000-0000-0000-0000-0000000000c1', 'test/c', 'hen', 0, 0, null, now() - interval '30 days', false, true),
  ('00000000-0000-0000-0000-0000000000d1', 'test/d', 'hen', null, null, null, null, false, true),
  ('00000000-0000-0000-0000-0000000000e1', 'test/e', 'emulator', 9999, 999, now(), now(), true, true),
  ('00000000-0000-0000-0000-0000000000f1', 'test/f', 'hen', 5000, 500, now(), now(), false, false);

-- CA6 fixture: a only has a 2-day-old snapshot; b has one 6.5 days old (and an older one
-- outside the 7-day window, which must be ignored).
insert into public.github_repo_snapshots (repo_id, captured_at, stars) values
  ('00000000-0000-0000-0000-0000000000a1', now() - interval '2 days', 90),
  ('00000000-0000-0000-0000-0000000000b1', now() - interval '10 days', 1),
  ('00000000-0000-0000-0000-0000000000b1', now() - interval '6 days 12 hours', 4),
  ('00000000-0000-0000-0000-0000000000b1', now() - interval '3 days', 8);

-- CA2: scores and components ---------------------------------------------------------------
select ok(abs((select score from public.app_ranking where full_name = 'test/a') - 80.0) <= 0.1, 'a score 80.0');
select ok(abs((select score from public.app_ranking where full_name = 'test/b') - 70.0) <= 0.1, 'b score 70.0');
select ok(abs((select score from public.app_ranking where full_name = 'test/c') - 7.5) <= 0.1, 'c score 7.5');
select is((select score from public.app_ranking where full_name = 'test/d'), 0.0, 'd score 0');
select results_eq(
  $$select stars_n, commits_n, recency_n from public.app_ranking where full_name = 'test/a'$$,
  $$values (1.0000::numeric, 0.5000::numeric, 1.0000::numeric)$$, 'a components');
select results_eq(
  $$select stars_n, commits_n, recency_n from public.app_ranking where full_name = 'test/b'$$,
  $$values (0.5000::numeric, 1.0000::numeric, 0.5000::numeric)$$, 'b components');

-- CA3: recency fallback ----------------------------------------------------------------
select is((select recency_source from public.app_ranking where full_name = 'test/a'), 'release', 'a uses release');
select is((select recency_source from public.app_ranking where full_name = 'test/c'), 'commit', 'c falls back to commit');
select is((select recency_n from public.app_ranking where full_name = 'test/c'), 0.2500, 'fallback_factor applied');
select is((select recency_source from public.app_ranking where full_name = 'test/d'), 'none', 'd has no recency source');
select is((select recency_n from public.app_ranking where full_name = 'test/d'), 0.0000, 'd recency is 0');

-- Ranks -----------------------------------------------------------------------------------
select results_eq(
  $$select full_name, rank, category_rank from public.app_ranking where not archived order by rank$$,
  $$values ('test/a', 1, 1), ('test/b', 2, 2), ('test/c', 3, 1), ('test/d', 4, 2)$$,
  'global and category ranks');

-- CA4: archived ----------------------------------------------------------------------------
select is((select rank from public.app_ranking where full_name = 'test/e'), null, 'archived has no rank');
select is((select category_rank from public.app_ranking where full_name = 'test/e'), null,
  'archived has no category rank');
select is((select archived from public.app_ranking where full_name = 'test/e'), true, 'archived is listed');

-- CA5: untracked ---------------------------------------------------------------------------
select is((select count(*)::int from public.app_ranking where full_name = 'test/f'), 0, 'untracked is hidden');

-- CA6: trend -------------------------------------------------------------------------------
select is((select stars_delta from public.app_ranking where full_name = 'test/a'), null,
  'no trend without enough history');
select is((select stars_delta from public.app_ranking where full_name = 'test/b'), 5,
  'trend = stars - oldest snapshot inside the window');
select is((select stars_delta from public.app_ranking where full_name = 'test/c'), null,
  'no trend without snapshots');

-- CA7: access control ----------------------------------------------------------------------
select hasnt_column('public', 'app_ranking', 'sync_error', 'view does not expose sync_error');

set local role anon;
select is((select count(*)::int from public.app_ranking), 5, 'anon reads app_ranking');
select is((select count(*)::int from public.score_settings), 1, 'anon reads score_settings');
select throws_ok($$update public.score_settings set trend_window_days = 14$$, '42501', null,
  'anon cannot update score_settings');
select throws_ok($$delete from public.score_settings$$, '42501', null,
  'anon cannot delete score_settings');
reset role;

select * from finish();
rollback;
