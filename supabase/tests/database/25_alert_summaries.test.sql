-- SPEC035 / T1 — sentences of the alerts: constraints, permissions, audit and active_alerts (CA1).
begin;
select plan(32);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

insert into public.github_repos (full_name, category, description, tracked)
values ('T35/Repo', 'payload', 'Original repo description', true);
insert into public.catalog_sources (id, kind, name, repo, path, review_note)
values ('t35-src', 'prosperostore', 'T35', 'a/b', 'apps', 'test');
insert into public.catalog_apps (id, source_id, app_key, name, description)
values ('00000000-0000-0000-0000-000000000035', 't35-src', 'APP1', 'App', 'Original app description');

insert into public.alerts (dedupe_key, type, origin, title, source_name, source_url, published_at,
                           expires_at, catalog_app_id, subject_kind, subject_key)
select 't35-' || v.title, 'release', v.origin, v.title, 's', 'https://example.org/t35', now(),
       now() + interval '5 days', v.app::uuid, v.kind, v.key
  from (values
    ('T35 repo', 'github', null, 'repo', 't35/repo'),
    ('T35 app', 'catalog', '00000000-0000-0000-0000-000000000035', 'app', 't35-src:APP1'),
    ('T35 video', 'youtube', null, 'video', 't35vid'),
    ('T35 radar', 'radar', null, null, null)
  ) as v(title, origin, app, kind, key);
update public.alert_types set enabled = true where type = 'release';

-- constraints ---------------------------------------------------------------------------------------
select throws_ok($$insert into public.alert_summaries (kind, subject_key) values ('other', 'x')$$,
  '23514', null, 'kind is repo, app or video');
select throws_ok($$insert into public.alert_summaries (kind, subject_key, ai_text) values ('video', 'x', '   ')$$,
  '23514', null, 'the automatic text is not blank');
select throws_ok($$insert into public.alert_summaries (kind, subject_key, manual_text) values ('video', 'x', repeat('a', 141))$$,
  '23514', null, 'the manual text has 140 characters at most');
select lives_ok($$insert into public.alert_summaries (kind, subject_key, ai_text, source_hash, processed_at)
                  values ('repo', 't35/repo', repeat('á', 140), 'h1', now())$$,
  '140 characters are allowed');
select throws_ok($$update public.alerts set subject_kind = 'repo' where dedupe_key = 't35-T35 radar'$$,
  '23514', null, 'kind and key of an alert go together');

-- view ----------------------------------------------------------------------------------------------
update public.alert_summaries set ai_text = 'Frase automática del proyecto.' where subject_key = 't35/repo';
set local role anon;
select results_eq(
  $$select title, summary, summary_origin, description from public.active_alerts
     where title like 'T35 %' order by title collate "C"$$,
  $$values ('T35 app', null, null, 'Original app description'),
           ('T35 radar', null, null, null),
           ('T35 repo', 'Frase automática del proyecto.', 'ai', 'Original repo description'),
           ('T35 video', null, null, null)$$,
  'anon gets the sentence, its origin and the original description (never for videos or radar)');

-- anon ------------------------------------------------------------------------------------------------
select lives_ok($$select kind, subject_key, ai_text, manual_text from public.alert_summaries$$,
  'anon reads the sentences');
select throws_ok($$select source_hash from public.alert_summaries$$, '42501', null,
  'anon does not read the internal state');
select throws_ok($$insert into public.alert_summaries (kind, subject_key, manual_text) values ('video', 't35vid', 'x')$$,
  '42501', null, 'anon cannot insert');
select throws_ok($$update public.alert_summaries set manual_text = 'x'$$, '42501', null, 'anon cannot update');
select throws_ok($$delete from public.alert_summaries$$, '42501', null, 'anon cannot delete');
select throws_ok($$select public.admin_set_alert_summary('video', 't35vid', 'x')$$, '42501', null,
  'anon cannot call the panel function');
reset role;

-- a signed-in user that is not admin ------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$select public.admin_set_alert_summary('video', 't35vid', 'Texto')$$, '42501', null,
  'a regular user cannot create a sentence');
select throws_ok($$select public.admin_set_alert_summary('repo', 't35/repo', 'Texto')$$, '42501', null,
  'a regular user cannot change a sentence');
select is_empty($$update public.alert_summaries set manual_text = 'x' returning 1$$,
  'a regular user cannot update (0 rows)');
reset role;

-- admin ----------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select lives_ok($$insert into public.alert_summaries (kind, subject_key, manual_text)
                  values ('app', 't35-src:APP1', 'Frase a mano de la app.')$$,
  'the admin creates the row of a subject the job has not seen');
select lives_ok($$select public.admin_set_alert_summary('repo', 't35/repo', '  Frase corregida.  ')$$,
  'the admin corrects a sentence');
select lives_ok($$select public.admin_set_alert_summary('video', 't35vid', 'Vídeo a mano.')$$,
  'the function creates the row too');
select throws_ok($$select public.admin_set_alert_summary('video', 't35vid', repeat('a', 141))$$,
  '23514', null, 'a long manual text is rejected');
select throws_ok($$update public.alert_summaries set ai_text = 'x' where subject_key = 't35/repo'$$,
  '42501', null, 'the admin cannot change the automatic text');
select throws_ok($$update public.alert_summaries set source_hash = 'x'$$, '42501', null,
  'the admin cannot change the hash');
select throws_ok($$insert into public.alert_summaries (kind, subject_key, ai_text) values ('video', 'v2', 'x')$$,
  '42501', null, 'the admin cannot insert an automatic text');
select throws_ok($$delete from public.alert_summaries$$, '42501', null, 'nobody deletes from the panel');
select is((select summary || '|' || summary_origin from public.active_alerts where title = 'T35 repo'),
  'Frase corregida.|manual', 'the manual text wins and is trimmed');
select is((select count(*)::int from public.admin_audit
            where table_name = 'alert_summaries' and row_key = 't35/repo' and action = 'update'
              and after ->> 'manual_text' = 'Frase corregida.'), 1, 'the change is audited');
select is((select count(*)::int from public.admin_audit
            where table_name = 'alert_summaries' and row_key = 't35-src:APP1' and action = 'insert'),
  1, 'the creation is audited');
reset role;
set local request.jwt.claims = '';

-- the job never overrides a manual sentence (its upsert only writes its own columns) -------------------
insert into public.alert_summaries as s (kind, subject_key, ai_text, source_hash, processed_at)
values ('repo', 't35/repo', 'Otra frase automática.', 'h2', now())
on conflict (kind, subject_key) do update set
  ai_text = coalesce(excluded.ai_text, s.ai_text), source_hash = excluded.source_hash,
  processed_at = excluded.processed_at;
select is((select summary || '|' || summary_origin from public.active_alerts where title = 'T35 repo'),
  'Frase corregida.|manual', 'the job does not override a manual sentence');
select is((select count(*)::int from public.admin_audit
            where table_name = 'alert_summaries' and after ->> 'source_hash' = 'h2'), 0,
  'the job is not audited');

-- back to automatic --------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select lives_ok($$select public.admin_set_alert_summary('repo', 't35/repo', null)$$,
  'null goes back to the automatic text');
select is((select summary || '|' || summary_origin from public.active_alerts where title = 'T35 repo'),
  'Otra frase automática.|ai', 'the automatic text shows again');
select lives_ok($$select public.admin_set_alert_summary('video', 't35vid', '   ')$$,
  'a blank text is the same as null');
select is((select summary from public.active_alerts where title = 'T35 video'), null,
  'without any text there is no sentence');
reset role;
set local request.jwt.claims = '';

select * from finish();
rollback;
