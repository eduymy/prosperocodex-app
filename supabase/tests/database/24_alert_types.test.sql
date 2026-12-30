-- SPEC033 / T1 — editable alert types: columns, constraints, permissions, built-in protection,
-- cascade, audit and active_alerts (CA1).
begin;
select plan(33);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- built-in types and columns ----------------------------------------------------------------------
select results_eq($$select type from public.alert_types where builtin order by type collate "C"$$,
  $$values ('dns'), ('exploit'), ('firmware'), ('new_app'), ('patch'), ('release'), ('video'), ('warning')$$,
  'the 8 types of the ingest are built in');
select col_not_null('public', 'alert_types', 'priority', 'priority is required');
select col_not_null('public', 'alert_types', 'phrases', 'phrases is required');

-- constraints ---------------------------------------------------------------------------------------
select throws_ok($$insert into public.alert_types (type, label, weight) values ('Bad Slug', 'x', 1)$$,
  '23514', null, 'the identifier is a slug');
select throws_ok($$insert into public.alert_types (type, label, weight) values ('t33-blank', '  ', 1)$$,
  '23514', null, 'the label is not blank');
select throws_ok($$insert into public.alert_types (type, label, weight, priority) values ('t33-prio', 'x', 1, 0)$$,
  '23514', null, 'priority is positive');
select throws_ok($$insert into public.alert_types (type, label, weight, icon) values ('t33-icon', 'x', 1, 'Bad Icon')$$,
  '23514', null, 'the icon is a kebab-case key');
select throws_ok($$insert into public.alert_types (type, label, weight, tone) values ('t33-tone', 'x', 1, 'blue')$$,
  '23514', null, 'the tone is one of the four of the web');
select lives_ok($$insert into public.alert_types (type, label, weight) values ('t33_under', 'x', 1)$$,
  'underscores are allowed, like new_app');
select is((select priority || ':' || icon || ':' || tone || ':' || builtin || ':' || cardinality(phrases)
             from public.alert_types where type = 't33_under'),
  '100:bell:neutral:false:0', 'defaults of a new type');

-- anon ------------------------------------------------------------------------------------------------
set local role anon;
select lives_ok($$select type, label, weight, enabled, priority, icon, tone, phrases, builtin from public.alert_types$$,
  'anon reads the alert types');
select throws_ok($$insert into public.alert_types (type, label, weight) values ('t33-anon', 'A', 1)$$,
  '42501', null, 'anon cannot insert');
select throws_ok($$update public.alert_types set priority = 1$$, '42501', null, 'anon cannot update');
select throws_ok($$delete from public.alert_types$$, '42501', null, 'anon cannot delete');
reset role;

-- a signed-in user that is not admin ------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$insert into public.alert_types (type, label, weight) values ('t33-user', 'U', 1)$$,
  '42501', null, 'a regular user cannot insert');
select is_empty($$update public.alert_types set priority = 1 returning 1$$,
  'a regular user cannot update (0 rows)');
select is_empty($$delete from public.alert_types returning 1$$, 'a regular user cannot delete (0 rows)');
reset role;

-- admin ----------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select lives_ok($$insert into public.alert_types (type, label, weight, keywords, enabled, priority, icon, tone, phrases)
                  values ('t33-own', 'Propio', 1, array['zz'], true, 12, 'bell', 'danger', array['zz out'])$$,
  'the admin creates a type');
select lives_ok($$update public.alert_types
                     set label = 'Propio 2', weight = 2, keywords = array['yy'], enabled = true, priority = 13,
                         icon = 'bug', tone = 'success', phrases = array['yy out']
                   where type = 't33-own'$$, 'the admin edits every editable column');
select throws_ok($$update public.alert_types set type = 't33-other' where type = 't33-own'$$,
  '42501', null, 'the identifier cannot be edited');
select throws_ok($$update public.alert_types set builtin = true where type = 't33-own'$$,
  '42501', null, 'builtin cannot be edited');
select throws_ok($$insert into public.alert_types (type, label, weight, builtin) values ('t33-built', 'B', 1, true)$$,
  '42501', null, 'nobody creates a built-in type from the panel');
select throws_ok($$delete from public.alert_types where type = 'warning'$$,
  'AL001', 'alert type warning is built in and cannot be deleted (disable it instead)',
  'a built-in type cannot be deleted');
select lives_ok($$update public.alert_types set enabled = false where type = 'video'$$,
  'a built-in type can be disabled');
reset role;
set local request.jwt.claims = '';

-- view and cascade -----------------------------------------------------------------------------------
insert into public.alerts (dedupe_key, type, origin, title, source_name, source_url, published_at, expires_at)
values ('t33-alert', 't33-own', 'youtube', 'T33', 'Channel', 'https://example.org/t33', now(),
        now() + interval '5 days');
insert into public.alerts (dedupe_key, type, origin, title, source_name, source_url, published_at,
                           expires_at, hidden)
select 't33-' || o, 't33-own', o, 'T33 ' || o, 's', 'https://example.org/t33', now(), now() + interval '5 days', true
  from unnest(array['youtube', 'github', 'catalog', 'radar']) as o;
set local role anon;
select is((select label || ':' || icon || ':' || tone from public.active_alerts where title = 'T33'),
  'Propio 2:bug:success', 'active_alerts carries label, icon and tone');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is_empty($$delete from public.alert_types where type = 't33-own' returning 1$$,
  'a regular user cannot delete an own type');
reset role;
select is((select count(*)::int from public.alerts where type = 't33-own' and active), 5,
  'and its alerts are not touched: RLS filters before the trigger');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select lives_ok($$delete from public.alert_types where type = 't33-own'$$,
  'the admin deletes an own type that has alerts');
reset role;
set local request.jwt.claims = '';
select results_eq(
  $$select origin, type, hidden, active from public.alerts
     where dedupe_key like 't33-%' and dedupe_key <> 't33-alert' order by origin collate "C"$$,
  $$values ('catalog', 'new_app', true, false), ('github', 'release', true, false),
           ('radar', 'firmware', true, false), ('youtube', 'video', true, false)$$,
  'its alerts move to the built-in type of their origin, inactive, and stay hidden');
set local role anon;
select is((select count(*)::int from public.active_alerts where title like 'T33%'), 0,
  'they stop showing until the next ingest (RF3)');
reset role;

-- audit -----------------------------------------------------------------------------------------------
select is((select count(*)::int from public.admin_audit
            where table_name = 'alert_types' and row_key = 't33-own' and action = 'insert'
              and user_id = '00000000-0000-0000-0000-00000000000a'), 1, 'the creation is audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'alert_types' and row_key = 't33-own' and action = 'update'
              and user_id = '00000000-0000-0000-0000-00000000000a'), 1, 'the change is audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'alert_types' and row_key = 't33-own' and action = 'delete'
              and user_id = '00000000-0000-0000-0000-00000000000a'), 1, 'the deletion is audited');

select * from finish();
rollback;
