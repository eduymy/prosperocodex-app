-- SPEC024 / T2 — Ingest launcher (CA1, CA2, RNF1).
-- Nothing ever reaches GitHub: the token is fake and every queued request is rolled back before
-- the pg_net worker can see it. Never add a commit to this file.
begin;
select plan(50);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- Independent of local data (all of it is rolled back).
delete from vault.secrets where name = 'github_dispatch_token';
delete from ingest_launcher.launches;

create temp table t (name text primary key, id bigint) on commit drop;

-- Schedules (CA2) ---------------------------------------------------------------------------------
select lives_ok($$select ingest_launcher.schedule_jobs()$$, 'the jobs can be scheduled again');
select lives_ok($$select ingest_launcher.schedule_jobs()$$, 'and once more');
select results_eq(
  $$select jobname::text, schedule::text, command::text, active from cron.job
     where jobname like 'ingest-launcher-%' order by jobname$$,
  $$values ('ingest-launcher-alerts', '17 * * * *', 'select ingest_launcher.launch_alerts()', true),
           ('ingest-launcher-github', '0 0,6,12,18 * * *',
            'select ingest_launcher.launch_github()', true)$$,
  'there are exactly two jobs, with their schedules');

-- Without token (CA1) -----------------------------------------------------------------------------
create temp table q on commit drop as select count(*) as n from net.http_request_queue;
select lives_ok($$select ingest_launcher.launch_alerts()$$, 'the alerts job runs without token');
select lives_ok($$select ingest_launcher.launch_github()$$, 'the github job runs without token');
select results_eq(
  $$select workflow, result, request_id from ingest_launcher.launches order by workflow$$,
  $$values ('ingest-alerts.yml', 'no_token', null::bigint),
           ('ingest-github.yml', 'no_token', null::bigint)$$,
  'both launches are recorded as no_token');
select is((select count(*) from net.http_request_queue), (select n from q),
  'nothing was queued without token');

select throws_ok($$select ingest_launcher.launch('ci.yml')$$, '22023', null,
  'another workflow is rejected');
select throws_ok($$select ingest_launcher.launch('../../x')$$, '22023', null,
  'a path is rejected');
select throws_ok($$select ingest_launcher.launch(null)$$, '22023', null, 'null is rejected');

-- With a fake token (CA1) -------------------------------------------------------------------------
select vault.create_secret(E'fake-token-spec024\n', 'github_dispatch_token');

insert into t select 'alerts', ingest_launcher.launch_alerts();
insert into t select 'gh0', ingest_launcher.launch_github('2026-12-29 00:00:05+00');
insert into t select 'gh6', ingest_launcher.launch_github('2026-12-29 06:00:05+00');

create temp view sent as
  select t.name, l.result, l.message, r.*
    from t
    join ingest_launcher.launches l on l.id = t.id
    join net.http_request_queue r on r.id = l.request_id;

select is((select count(*)::int from sent where result = 'sent'), 3, 'three requests are queued');
select is((select url from sent where name = 'alerts'),
  'https://api.github.com/repos/eduymy/prosperocodex-app/actions/workflows/ingest-alerts.yml/dispatches',
  'alerts URL');
select is((select url from sent where name = 'gh0'),
  'https://api.github.com/repos/eduymy/prosperocodex-app/actions/workflows/ingest-github.yml/dispatches',
  'github URL');
select is((select method::text from sent where name = 'alerts'), 'POST', 'it is a POST');
select is((select headers ->> 'Authorization' from sent where name = 'alerts'),
  'Bearer fake-token-spec024', 'the token goes in the header, without surrounding blanks');
select is((select headers ->> 'X-GitHub-Api-Version' from sent where name = 'alerts'),
  '2022-11-28', 'API version header');
select is((select headers ->> 'Accept' from sent where name = 'alerts'),
  'application/vnd.github+json', 'Accept header');
select is((select convert_from(body, 'UTF8')::jsonb from sent where name = 'alerts'),
  '{"ref": "main"}'::jsonb, 'alerts has no inputs');
select is((select convert_from(body, 'UTF8')::jsonb from sent where name = 'gh0'),
  '{"ref": "main", "inputs": {"discover": "true"}}'::jsonb, 'the 00:00 run discovers');
select is((select convert_from(body, 'UTF8')::jsonb from sent where name = 'gh6'),
  '{"ref": "main", "inputs": {"discover": "false"}}'::jsonb, 'the other runs do not');
select is((select count(*)::int from ingest_launcher.launches l where l::text like '%fake-token%'),
  0, 'the token is not in the launches table');
select is((select count(*)::int from cron.job j where j::text like '%fake-token%'), 0,
  'the token is not in cron.job');

-- Outcomes ----------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select results_eq(
  $$select workflow, last_result, token_configured from public.admin_ingest_launch_status()$$,
  $$values ('ingest-alerts.yml', 'sent', true), ('ingest-github.yml', 'sent', true)$$,
  'a fresh launch is shown as sent');
reset role;
-- Owner of the temp table with the admin claims; the admin role reads it below.
create temp table saved on commit drop as
  select distinct token_saved_at from public.admin_ingest_launch_status();
grant select on saved to authenticated;
set local request.jwt.claims = '';

select results_eq(
  $$select token_saved_at from saved$$,
  $$select created_at from vault.secrets where name = 'github_dispatch_token'$$,
  'token_saved_at is the creation date of the secret');
select vault.update_secret(id, 'fake-token-spec024-renewed')
  from vault.secrets where name = 'github_dispatch_token';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select results_eq(
  $$select distinct token_saved_at from public.admin_ingest_launch_status()$$,
  $$select token_saved_at from saved$$,
  'renewing the token keeps token_saved_at');
reset role;
set local request.jwt.claims = '';

insert into net._http_response (id, status_code, content, timed_out, error_msg)
select l.request_id, v.code, 'secret body', v.timeout, v.err
  from (values ('alerts', 204, false, null),
               ('gh0', 401, false, null),
               ('gh6', null, true, 'Timeout was reached')) v(name, code, timeout, err)
  join t on t.name = v.name
  join ingest_launcher.launches l on l.id = t.id;

select results_eq(
  $$select t.name, s.result, s.http_status from t
      join ingest_launcher.launch_state s on s.id = t.id order by t.name$$,
  $$values ('alerts', 'accepted', 204), ('gh0', 'rejected', 401), ('gh6', 'failed', null::int)$$,
  'accepted, rejected and timed out');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select results_eq(
  $$select workflow, last_result, last_http_status, last_accepted_at is not null
      from public.admin_ingest_launch_status()$$,
  $$values ('ingest-alerts.yml', 'accepted', 204, true),
           ('ingest-github.yml', 'failed', null::int, false)$$,
  'the status reads the responses live');
reset role;
set local request.jwt.claims = '';
select is((select count(*)::int from ingest_launcher.launches where result = 'sent'), 3,
  'reading the status does not write');

-- A 204 older than its launch belongs to a previous life of the request sequence.
insert into ingest_launcher.launches (workflow, launched_at, request_id, result, message) values
  ('ingest-alerts.yml', now() - interval '1 hour', -1, 'sent', 'lost'),
  ('ingest-alerts.yml', now() - interval '2 hours', -2, 'sent', 'stale id'),
  ('ingest-alerts.yml', now() - interval '31 days', null, 'no_token', 'old');
insert into net._http_response (id, status_code, created) values (-2, 204, now() - interval '5 hours');
insert into ingest_launcher.launches (workflow, request_id, result, message) values
  ('ingest-alerts.yml', -3, 'sent', 'server error'),
  ('ingest-alerts.yml', -4, 'sent', 'forbidden'),
  ('ingest-alerts.yml', -5, 'sent', 'network');
insert into net._http_response (id, status_code, timed_out, error_msg) values
  (-3, 502, false, null), (-4, 403, false, null), (-5, null, false, 'Could not resolve host');

insert into cron.job_run_details (runid, jobid, database, username, command, status, start_time, end_time)
select v.runid, jobid, 'postgres', 'postgres', 'spec024-test', 'succeeded', now() - v.age, now() - v.age
  from cron.job, (values (-24001, interval '31 days'), (-24002, interval '1 day')) v(runid, age)
 where jobname = 'ingest-launcher-alerts';

select lives_ok($$select ingest_launcher.launch_alerts()$$, 'the next launch settles the others');

select results_eq(
  $$select request_id, result, http_status from ingest_launcher.launches
     where request_id < 0 order by request_id desc$$,
  $$values (-1::bigint, 'failed', null::int), (-2, 'failed', null), (-3, 'failed', 502),
           (-4, 'rejected', 403), (-5, 'failed', null)$$,
  'lost, stale id, 5xx, 403 and network error');
select results_eq(
  $$select t.name, l.result, l.http_status from t
      join ingest_launcher.launches l on l.id = t.id order by t.name$$,
  $$values ('alerts', 'accepted', 204), ('gh0', 'rejected', 401), ('gh6', 'failed', null::int)$$,
  'the outcomes are stored');
select is((select count(*)::int from ingest_launcher.launches l where l::text like '%secret body%'),
  0, 'the response body is never stored');
select is((select count(*)::int from ingest_launcher.launches where message = 'old'), 0,
  'launches older than 30 days are deleted');
select is((select count(*)::int from cron.job_run_details where command = 'spec024-test'), 1,
  'old cron history of our jobs is deleted');

-- Permissions (RNF1, CA2) -------------------------------------------------------------------------
select ok(not has_schema_privilege('anon', 'ingest_launcher', 'usage'),
  'anon has no usage on the private schema');
select ok(not has_schema_privilege('authenticated', 'ingest_launcher', 'usage'),
  'authenticated has no usage on the private schema');
select is(
  (select count(*)::int
     from pg_proc p, unnest(array['anon', 'authenticated']) r
    where p.pronamespace = 'ingest_launcher'::regnamespace
      and has_function_privilege(r, p.oid, 'execute')),
  0, 'no private function is executable by anon or authenticated');
select is(
  (select count(*)::int
     from unnest(array['ingest_launcher.launches', 'ingest_launcher.launch_state']) rel,
          unnest(array['anon', 'authenticated']) r
    where has_table_privilege(r, rel, 'select, insert, update, delete')),
  0, 'no table or view privilege for anon or authenticated');
select ok((select relrowsecurity from pg_class where oid = 'ingest_launcher.launches'::regclass),
  'RLS is enabled');
select ok(not has_function_privilege('anon', 'public.admin_ingest_launch_status()', 'execute'),
  'anon cannot execute the status function');
select is(
  (select proconfig from pg_proc where oid = 'public.admin_ingest_launch_status()'::regprocedure),
  array['search_path=""'], 'the security definer function has a fixed search_path');

set local role anon;
select throws_ok($$select ingest_launcher.launch('ingest-alerts.yml')$$, '42501', null,
  'anon cannot launch');
select throws_ok($$select * from ingest_launcher.launches$$, '42501', null,
  'anon cannot read the launches');
select throws_ok($$select * from vault.decrypted_secrets$$, '42501', null,
  'anon cannot read Vault');
select throws_ok($$select * from public.admin_ingest_launch_status()$$, '42501', null,
  'anon cannot read the status');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$select ingest_launcher.launch_alerts()$$, '42501', null,
  'a regular user cannot launch');
select throws_ok($$select * from ingest_launcher.launches$$, '42501', null,
  'a regular user cannot read the launches');
select throws_ok($$select * from vault.decrypted_secrets$$, '42501', null,
  'a regular user cannot read Vault');
select throws_ok($$select * from public.admin_ingest_launch_status()$$, '42501', 'admin only',
  'a regular user does not get the status');
reset role;
set local request.jwt.claims = '';

-- Never launched and no token.
delete from vault.secrets where name = 'github_dispatch_token';
delete from ingest_launcher.launches;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select results_eq(
  $$select workflow, last_launched_at, last_result, last_accepted_at, token_configured,
           token_saved_at
      from public.admin_ingest_launch_status()$$,
  $$values ('ingest-alerts.yml', null::timestamptz, null::text, null::timestamptz, false,
            null::timestamptz),
           ('ingest-github.yml', null, null, null, false, null)$$,
  'one row per workflow even with no launches');
reset role;

select * from finish();
rollback;
