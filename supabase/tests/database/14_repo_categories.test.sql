-- SPEC016 / T1 — repo_categories, suggest_category, preview and apply (CA1, CA2, CA4).
begin;
select plan(41);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- seed ------------------------------------------------------------------------------------------
select is((select count(*)::int from public.repo_categories
            where slug in ('hen', 'exploit', 'payload', 'game-manager', 'emulator', 'themes', 'network',
                           'tools', 'store')), 9, 'the 9 categories exist');
select is((select label || ':' || icon from public.repo_categories where slug = 'store'), 'Store:store',
  'store is labelled Store');
select ok((select max(sort_order) from public.repo_categories where slug <> 'store')
        < (select sort_order from public.repo_categories where slug = 'store'), 'store is last');
select ok(exists (select 1 from public.github_text_queries where query = 'ps5 store in:name,description'),
  'the ps5 store discovery query is seeded');

-- FK ---------------------------------------------------------------------------------------------
select throws_ok($$insert into public.github_repos (full_name, category) values ('cat/bad', 'nope')$$,
  '23503', null, 'github_repos.category must exist in repo_categories');
select lives_ok($$insert into public.github_repos (full_name, category, tracked) values ('cat/store-ok', 'store', false)$$,
  'store is a valid repo category');
select throws_ok($$delete from public.repo_categories where slug = 'store'$$,
  '23503', null, 'a category with repos cannot be deleted');

-- alert settings array ---------------------------------------------------------------------------
select throws_ok($$update public.alert_settings set release_alert_categories = array['hen', 'nope']$$,
  '23503', null, 'unknown category in the alert settings is rejected');
select lives_ok($$update public.alert_settings set release_alert_categories = array['hen', 'store']$$,
  'known categories are accepted in the alert settings');

-- RLS ---------------------------------------------------------------------------------------------
set local role anon;
select ok((select count(*) from public.repo_categories) >= 9, 'anon reads the categories');
select throws_ok($$insert into public.repo_categories (slug, label, icon, hue) values ('anon-cat', 'A', 'cpu', 1)$$,
  '42501', null, 'anon cannot insert');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$insert into public.repo_categories (slug, label, icon, hue) values ('user-cat', 'U', 'cpu', 1)$$,
  '42501', null, 'a regular user cannot insert');
select is_empty($$update public.repo_categories set label = 'Hacked' where slug = 'hen' returning 1$$,
  'a regular user cannot update (0 rows)');
select is_empty($$delete from public.repo_categories where slug = 'tools' returning 1$$,
  'a regular user cannot delete (0 rows)');
select throws_ok($$select public.admin_category_suggestions()$$, '42501', null, 'a regular user cannot preview');
select throws_ok($$select public.admin_apply_category_suggestions(array[]::uuid[])$$, '42501', null,
  'a regular user cannot apply');
reset role;

-- admin: CRUD and audit ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select lives_ok($$insert into public.repo_categories (slug, label, icon, hue, keywords, sort_order)
                  values ('cat-test', 'Prueba', 'wrench', 10, array['zzprueba'], 500)$$,
  'the admin creates a category');
select lives_ok($$update public.repo_categories set label = 'Prueba 2', hue = 20 where slug = 'cat-test'$$,
  'the admin edits a category');
select throws_ok($$update public.repo_categories set slug = 'cat-test2' where slug = 'cat-test'$$,
  '42501', null, 'the slug is not editable from the panel');
select throws_ok($$insert into public.repo_categories (slug, label, icon, hue) values ('Bad Slug', 'x', 'cpu', 1)$$,
  '23514', null, 'the slug must be kebab-case');
select throws_ok($$insert into public.repo_categories (slug, label, icon, hue) values ('hue-bad', 'x', 'cpu', 360)$$,
  '23514', null, 'the hue is 0-359');
select lives_ok($$delete from public.repo_categories where slug = 'cat-test'$$,
  'the admin deletes a category without repos');
reset role;
select is((select count(*)::int from public.admin_audit
            where table_name = 'repo_categories' and row_key = 'cat-test'
              and user_id = '00000000-0000-0000-0000-00000000000a'), 3,
  'insert, update and delete are audited');

-- suggest_category --------------------------------------------------------------------------------
select is(public.suggest_category('x/ps5-store', null, '{}'), 'store', 'a hyphenated name matches the keyword');
select is(public.suggest_category('x/Foo', 'A homebrew STORE for PS5', '{}'), 'store',
  'case-insensitive match in the description');
select is(public.suggest_category('x/foo', null, array['ps5-store']), 'store', 'topics match');
select is(public.suggest_category('x/emulsion', 'an emulsion tool', '{}'), null, 'emu does not match emulsion');
select is(public.suggest_category('x/emu-core', null, '{}'), 'emulator', 'emu matches as a whole word');
select is(public.suggest_category('x/foo', 'a nice game manager', '{}'), 'game-manager',
  'multi-word keyword');
select is(public.suggest_category('x/game-manager', null, '{}'), 'game-manager',
  'multi-word keyword also matches with a hyphen');
select is(public.suggest_category('x/store-app', 'uses a payload', '{}'), 'store',
  'name wins over description (store in name, payload in description)');
select is(public.suggest_category('x/foo', 'payload for the store', '{}'), 'payload',
  'both only in the description: lowest sort_order wins');
update public.repo_categories set enabled = false where slug = 'store';
select is(public.suggest_category('x/ps5-store', null, '{}'), null, 'disabled categories are not suggested');
update public.repo_categories set enabled = true where slug = 'store';
select is(public.suggest_category('x/foo', 'nothing here', '{}'), null, 'no match gives null');

-- preview and apply ---------------------------------------------------------------------------------
insert into public.github_repos (id, full_name, category, description, topics, tracked) values
  ('30000000-0000-0000-0000-000000000001', 'sugg/ps5-store', 'tools', 'x', '{}', true),
  ('30000000-0000-0000-0000-000000000002', 'sugg/exploit-hub', 'tools', 'has a payload', '{}', true),
  ('30000000-0000-0000-0000-000000000003', 'sugg/same-store', 'store', 'x', '{}', true),
  ('30000000-0000-0000-0000-000000000004', 'sugg/untracked-store', 'tools', 'x', '{}', false);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select suggested_category || ':' || matched_keyword || ':' || current_category
             from public.admin_category_suggestions() where full_name = 'sugg/ps5-store'),
  'store:store:tools', 'preview shows suggestion, keyword and current category');
select is((select suggested_category from public.admin_category_suggestions() where full_name = 'sugg/exploit-hub'),
  'exploit', 'name keyword wins in the preview');
select is((select count(*)::int from public.admin_category_suggestions()
            where full_name in ('sugg/same-store', 'sugg/untracked-store')), 0,
  'same category and untracked repos are not proposed');
select is(public.admin_apply_category_suggestions(array['30000000-0000-0000-0000-000000000001',
                                                         '30000000-0000-0000-0000-000000000003',
                                                         '30000000-0000-0000-0000-000000000004']::uuid[]),
  1, 'apply changes only requested repos that still differ and are tracked');
reset role;

select is((select category from public.github_repos where full_name = 'sugg/ps5-store'), 'store',
  'the requested repo changed');
select is((select category from public.github_repos where full_name = 'sugg/exploit-hub'), 'tools',
  'the repo not requested did not change');
select is((select count(*)::int from public.admin_audit
            where table_name = 'github_repos' and after ->> 'full_name' = 'sugg/ps5-store'
              and after ->> 'category' = 'store' and before ->> 'category' = 'tools'
              and user_id = '00000000-0000-0000-0000-00000000000a'), 1, 'the reclassification is audited');

select * from finish();
rollback;
