-- SPEC005 / T3–T4 — alert configuration, catalog apps, alerts and active_alerts (CA9).
begin;
select plan(25);

select has_table('public', 'alert_settings', 'alert_settings exists');
select has_table('public', 'alert_types', 'alert_types exists');
select has_table('public', 'youtube_channels', 'youtube_channels exists');
select has_table('public', 'catalog_sources', 'catalog_sources exists');
select has_table('public', 'catalog_apps', 'catalog_apps exists');
select has_table('public', 'alerts', 'alerts exists');
select has_view('public', 'active_alerts', 'active_alerts exists');

-- Constraints --------------------------------------------------------------------------------
select throws_ok(
  $$insert into public.alert_types (type, label, weight) values ('Bad Type', 'Rumor', 1)$$,
  '23514', null, 'a badly formed alert type is rejected');
select throws_ok(
  $$insert into public.alert_types (type, label, weight) values ('dns', 'DNS', 0)$$,
  '23514', null, 'non-positive weight is rejected');
select throws_ok(
  $$insert into public.alert_settings (id, alert_ttl_days, half_life_hours, first_run_days, youtube_max_results)
    values (2, 7, 48, 14, 10)$$,
  '23514', null, 'alert_settings accepts a single row');
select throws_ok(
  $$insert into public.catalog_sources (id, kind, name, repo, path, review_note)
    values ('x', 'store', 'X', 'a/b', 'apps', 'n')$$,
  '23514', null, 'unknown catalog kind is rejected');

-- Fixture (rolled back) ----------------------------------------------------------------------
delete from public.alerts;
delete from public.alert_settings;
insert into public.alert_settings (alert_ttl_days, half_life_hours, first_run_days, youtube_max_results)
values (7, 24, 14, 10);
insert into public.alert_types (type, label, weight, enabled) values
  ('firmware', 'Firmware nuevo', 1.5, true),
  ('exploit',  'Exploit o HEN',  1.0, true),
  ('dns',      'Caída de DNS',   2.0, false)
on conflict (type) do update set
  label = excluded.label, weight = excluded.weight, enabled = excluded.enabled;

insert into public.alerts (dedupe_key, type, origin, title, source_name, source_url, published_at, expires_at, active, hidden)
values
  ('a-fw',      'firmware', 'radar',   'FW 14.42', 'Sony',    'https://example.org/fw', now() - interval '24 hours', now() + interval '6 days', true,  false),
  ('a-exploit', 'exploit',  'github',  'nexHEN',   'a/b',     'https://example.org/ex', now() - interval '1 hour',   now() + interval '6 days', true,  false),
  ('a-expired', 'exploit',  'github',  'Old',      'a/b',     'https://example.org/o',  now() - interval '8 days',   now() - interval '1 day',  true,  false),
  ('a-hidden',  'exploit',  'youtube', 'Hidden',   'Channel', 'https://example.org/h',  now() - interval '1 hour',   now() + interval '6 days', true,  true),
  ('a-off',     'exploit',  'youtube', 'Inactive', 'Channel', 'https://example.org/i',  now() - interval '1 hour',   now() + interval '6 days', false, false),
  ('a-dns',     'dns',      'youtube', 'DNS down', 'Channel', 'https://example.org/d',  now() - interval '1 hour',   now() + interval '6 days', true,  false);

-- CA9: filters and score ------------------------------------------------------------------------
select results_eq($$select title from public.active_alerts order by title$$,
  $$values ('FW 14.42'), ('nexHEN')$$,
  'expired, hidden, inactive and disabled-type alerts are excluded');
select is((select round(alert_score, 2) from public.active_alerts where title = 'FW 14.42'),
  0.75::numeric, 'score = weight × 0.5^(age / half-life): 1.5 × 0.5^(24/24)');
select results_eq($$select title from public.active_alerts order by alert_score desc$$,
  $$values ('nexHEN'), ('FW 14.42')$$, 'fresher alert ranks first (0.97 > 0.75)');
update public.alert_types set weight = 3 where type = 'firmware';
select results_eq($$select title from public.active_alerts order by alert_score desc$$,
  $$values ('FW 14.42'), ('nexHEN')$$, 'changing a weight reorders without reprocessing');
select is((select label from public.active_alerts where title = 'nexHEN'), 'Exploit o HEN',
  'label comes from alert_types');

-- Catalog apps cascade -----------------------------------------------------------------------
insert into public.catalog_sources (id, kind, name, repo, path, review_note, last_sha)
values ('test-store', 'prosperostore', 'Test', 'a/b', 'apps', 'ok', 'abc');
insert into public.catalog_apps (source_id, app_key, name, raw) values ('test-store', 'APP00001', 'App', '{}');
select throws_ok(
  $$insert into public.catalog_apps (source_id, app_key, name) values ('test-store', 'APP00001', 'Dup')$$,
  '23505', null, 'app_key is unique per source');

-- CA9: access control ---------------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from public.active_alerts), 2, 'anon reads active_alerts');
select is((select count(*)::int from public.alert_types where type in ('firmware', 'exploit', 'dns')), 3,
  'anon reads alert_types');
select lives_ok($$select app_key, name, source_repo from public.catalog_apps$$, 'anon reads public catalog_apps columns');
select throws_ok($$select raw from public.catalog_apps$$, '42501', null, 'anon cannot read catalog_apps.raw');
select throws_ok($$select last_sha from public.catalog_sources$$, '42501', null, 'anon cannot read catalog_sources.last_sha');
select throws_ok($$select last_error from public.youtube_channels$$, '42501', null, 'anon cannot read youtube_channels.last_error');
select throws_ok($$update public.alerts set hidden = true$$, '42501', null, 'anon cannot update alerts');
select throws_ok($$insert into public.alert_types (type, label, weight) values ('patch', 'P', 1)$$,
  '42501', null, 'anon cannot insert alert_types');
reset role;

select * from finish();
rollback;
