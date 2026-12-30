-- SPEC013 / T1 — catalog_apps.image_url: CHECK, anon read and active_alerts (CA5).
begin;
select plan(11);

insert into public.catalog_sources (id, kind, name, repo, path, review_note, last_sha)
values ('img-store', 'prosperostore', 'Img', 'a/b', 'apps', 'ok', 'abc');

select has_column('public', 'catalog_apps', 'image_url', 'catalog_apps.image_url exists');
select lives_ok($$insert into public.catalog_apps (source_id, app_key, name, image_url)
  values ('img-store', 'IMG00001', 'Ok', 'https://raw.githubusercontent.com/o/r/main/icon.png')$$,
  'raw.githubusercontent.com https URL is accepted');
select lives_ok($$insert into public.catalog_apps (source_id, app_key, name)
  values ('img-store', 'IMG00002', 'Null')$$, 'NULL is accepted');
select throws_ok($$insert into public.catalog_apps (source_id, app_key, name, image_url)
  values ('img-store', 'IMG00003', 'x', 'http://raw.githubusercontent.com/o/r/main/i.png')$$,
  '23514', null, 'http is rejected');
select throws_ok($$insert into public.catalog_apps (source_id, app_key, name, image_url)
  values ('img-store', 'IMG00004', 'x', 'https://example.com/x.png')$$,
  '23514', null, 'other hosts are rejected');
select throws_ok($$insert into public.catalog_apps (source_id, app_key, name, image_url)
  values ('img-store', 'IMG00005', 'x', 'https://raw.githubusercontent.com.evil.com/i.png')$$,
  '23514', null, 'a look-alike host is rejected');
select throws_ok($$insert into public.catalog_apps (source_id, app_key, name, image_url)
  values ('img-store', 'IMG00006', 'x', 'https://raw.githubusercontent.com@evil.com/i.png')$$,
  '23514', null, 'userinfo trick is rejected');

insert into public.alert_types (type, label, weight, enabled) values ('new_app', 'Nueva app', 1, true)
  on conflict (type) do update set enabled = true;
insert into public.alerts (dedupe_key, type, origin, title, source_name, source_url, published_at,
                           expires_at, catalog_app_id)
select 'img-alert', 'new_app', 'catalog', 'Img app', 'Img', 'https://example.org/a', now(),
       now() + interval '5 days', id
from public.catalog_apps where app_key = 'IMG00001';

set local role anon;
select is((select image_url from public.catalog_apps where app_key = 'IMG00001'),
  'https://raw.githubusercontent.com/o/r/main/icon.png', 'anon reads catalog_apps.image_url');
select is((select image_url from public.active_alerts where title = 'Img app'),
  'https://raw.githubusercontent.com/o/r/main/icon.png', 'anon reads active_alerts.image_url');
select throws_ok($$select raw from public.catalog_apps$$, '42501', null, 'raw stays private');
reset role;

select is((select (array_agg(attname::text order by attnum))[13:15]
             from pg_attribute where attrelid = 'public.active_alerts'::regclass and attnum > 0),
  array['image_url', 'icon', 'tone'], 'later columns are only added at the end of active_alerts');

select * from finish();
rollback;
