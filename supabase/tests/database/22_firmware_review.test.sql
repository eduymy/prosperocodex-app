-- SPEC029 / T1 — review queue after a firmware release, "Sigue sin soporte" and its undo (CA1).
begin;
select plan(39);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- Independent of what the local database holds (everything is rolled back).
update public.firmware_info set latest_firmware = 14.42 where id = 1;
insert into public.github_repos (full_name, category, tracked, latest_release_tag, latest_release_at)
  values ('fr-test/Tool', 'tools', true, 'v2', '2026-12-01T00:00:00Z');
insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at, raw)
values
  ('github', 'fr-test/tool:release:2', 'https://github.com/fr-test/Tool/releases/tag/v2', 'v2', 'fr2',
   '2026-12-01T00:00:00Z', now(), '{"tag_name":"v2"}'),
  ('github', 'fr-test/tool:release:1', 'https://github.com/fr-test/Tool/releases/tag/v1', 'v1', 'fr1',
   '2026-11-01T00:00:00Z', now(), '{"tag_name":"v1"}');
insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
values
  ('fr-test-below',   'Below',   'tools', 'fr-test/Tool', 7.00, 13.60, 'works',   'https://example.com/a', '2026-12-16'),
  ('fr-test-norepo',  'No repo', 'tools', null,           null, 14.00, 'partial', 'https://example.com/b', '2026-12-16'),
  ('fr-test-patched', 'Patched', 'tools', null,           1.00, 12.00, 'patched', 'https://example.com/c', '2026-12-16'),
  ('fr-test-equal',   'Equal',   'tools', null,           1.00, 14.42, 'works',   'https://example.com/d', '2026-12-16'),
  ('fr-test-above',   'Above',   'tools', null,           1.00, 15.00, 'works',   'https://example.com/e', '2026-12-16'),
  ('fr-test-onwards', 'Onwards', 'tools', null,           1.00, null,  'works',   'https://example.com/f', '2026-12-16');
create temp table before_compat on commit drop as
  select * from public.firmware_compat where id like 'fr-test-%';
grant select on before_compat to authenticated;

create function pg_temp.queued() returns text language sql as
  $$select coalesce(string_agg(replace(id, 'fr-test-', ''), ',' order by id), '')
      from public.firmware_review_queue where id like 'fr-test-%'$$;

-- access ------------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select * from public.firmware_review_queue$$, '42501', null, 'anon cannot read the list');
select throws_ok($$select * from public.firmware_reviews$$, '42501', null, 'anon cannot read the decisions');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.42, '[]')$$, '42501', null, 'anon cannot keep');
select throws_ok($$select * from public.admin_undo_firmware_batch(gen_random_uuid())$$, '42501', null, 'anon cannot undo');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty($$select * from public.firmware_review_queue$$, 'a user sees an empty list');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.42, '[{"id":"fr-test-below","firmware_max":13.6}]')$$,
  '42501', null, 'a user cannot keep');
select throws_ok($$select * from public.admin_undo_firmware_batch(gen_random_uuid())$$, '42501', null, 'a user cannot undo');
select throws_ok($$insert into public.firmware_reviews (batch_id, entry_id, name, latest_firmware, firmware_max)
  values (gen_random_uuid(), 'fr-test-below', 'x', 14.42, 13.60)$$, '42501', null, 'no direct writes');

-- the list (RF1) ----------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is(pg_temp.queued(), 'below,norepo,patched', 'below is in; equal, above and onwards are not');
select results_eq(
  $$select kind_label is not null, latest_firmware, latest_release_tag, latest_release_url
      from public.firmware_review_queue where id = 'fr-test-below'$$,
  $$values (true, 14.42::numeric(5,2), 'v2', 'https://github.com/fr-test/Tool/releases/tag/v2')$$,
  'it brings the category, the latest firmware and the latest release');
select results_eq(
  $$select latest_release_tag, latest_release_url from public.firmware_review_queue where id = 'fr-test-norepo'$$,
  $$values (null::text, null::text)$$, 'an entry without repo has no release');

-- arguments ---------------------------------------------------------------------------------------
select throws_ok($$select * from public.admin_keep_firmware_batch(null, '[{"id":"x","firmware_max":1}]')$$,
  '22023', null, 'the firmware seen is required');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.42, '[]')$$, '22023', null, 'at least one');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.42,
  (select jsonb_agg(jsonb_build_object('id', 'x' || n, 'firmware_max', 1)) from generate_series(1, 101) n))$$,
  '22023', null, 'at most 100');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.42, '{}')$$, '22023', null, 'an array');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.42, '[{"id":"fr-test-below"}]')$$,
  '22023', null, 'each item carries its maximum');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.00, '[{"id":"fr-test-below","firmware_max":13.6}]')$$,
  'FW003', null, 'another latest firmware than the current one saves nothing');
select is(pg_temp.queued(), 'below,norepo,patched', 'still there');

-- keep, with partial errors (RF2) -----------------------------------------------------------------
create temp table kept on commit drop as select * from public.admin_keep_firmware_batch(14.42, $$[
  {"id":"fr-test-below","firmware_max":13.60}, {"id":"fr-test-norepo","firmware_max":"14.00"},
  {"id":"fr-test-patched","firmware_max":11.00}, {"id":"fr-test-equal","firmware_max":14.42},
  {"id":"fr-test-missing","firmware_max":1}, {"id":"fr-test-below","firmware_max":13.60}]$$);
select results_eq(
  $$select entry_id, name, result from kept$$,
  $$values ('fr-test-below', 'Below', 'kept'), ('fr-test-norepo', 'No repo', 'kept'),
           ('fr-test-patched', 'Patched', 'changed'), ('fr-test-equal', 'Equal', 'not_below'),
           ('fr-test-missing', null, 'not_found')$$,
  'one result per distinct entry, in the order sent');
select is((select count(distinct batch_id)::int from kept where batch_id is not null), 1, 'one batch');
select is(pg_temp.queued(), 'patched', 'the kept ones leave the list');
select results_eq(
  $$select * from public.firmware_compat where id like 'fr-test-%' order by id$$,
  $$select * from before_compat order by id$$, 'the matrix is untouched, verification date included');
select results_eq(
  $$select batch_id, result from public.admin_keep_firmware_batch(14.42, '[{"id":"fr-test-below","firmware_max":13.60}]')$$,
  $$values (null::uuid, 'already_resolved')$$, 'keeping twice does nothing');
select is((select count(*)::int from public.admin_audit
            where table_name = 'firmware_reviews' and action = 'insert' and row_key = 'fr-test-below'
              and user_id = '00000000-0000-0000-0000-00000000000a' and after ->> 'latest_firmware' = '14.42'),
  1, 'each decision is audited');

-- a new firmware brings them back ------------------------------------------------------------------
reset role;
update public.firmware_info set latest_firmware = 14.60 where id = 1;
set local role authenticated;
select is(pg_temp.queued(), 'below,equal,norepo,patched', 'all below the new firmware are back, "above" still is not');
select throws_ok($$select * from public.admin_keep_firmware_batch(14.42, '[{"id":"fr-test-equal","firmware_max":14.42}]')$$,
  'FW003', null, 'a decision taken on an old page is rejected');
reset role;
update public.firmware_info set latest_firmware = 14.42 where id = 1;

-- a corrected range that stays below comes back ----------------------------------------------------
update public.firmware_compat set firmware_max = 14.00 where id = 'fr-test-below';
set local role authenticated;
select is(pg_temp.queued(), 'below,patched', 'another maximum is another thing to review');
reset role;
update public.firmware_compat set firmware_max = 13.60, notes = 'edited' where id = 'fr-test-below';
set local role authenticated;
select is(pg_temp.queued(), 'patched', 'editing anything else keeps the decision');

-- undo ---------------------------------------------------------------------------------------------
select results_eq(
  $$select entry_id, result from public.admin_undo_firmware_batch((select batch_id from kept limit 1))$$,
  $$values ('fr-test-below', 'reopened'), ('fr-test-norepo', 'reopened')$$, 'undo reopens the batch');
select is(pg_temp.queued(), 'below,norepo,patched', 'back in the list');
select throws_ok($$select * from public.admin_undo_firmware_batch((select batch_id from kept limit 1))$$,
  '55000', null, 'undoing twice fails without changes');
select throws_ok($$select * from public.admin_undo_firmware_batch(gen_random_uuid())$$, 'P0002', null, 'unknown batch');
select ok(exists (select 1 from public.admin_audit
                   where table_name = 'firmware_reviews' and action = 'update' and row_key = 'fr-test-below'
                     and after ->> 'undone_by' = '00000000-0000-0000-0000-00000000000a'), 'the undo is audited');

create temp table again on commit drop as select * from public.admin_keep_firmware_batch(14.42,
  '[{"id":"fr-test-below","firmware_max":13.60},{"id":"fr-test-norepo","firmware_max":14.00}]');
select is((select count(*)::int from again where result = 'kept'), 2, 'it can be decided again');
reset role;
update public.firmware_compat set firmware_max = 14.10 where id = 'fr-test-norepo';
set local role authenticated;
select results_eq(
  $$select entry_id, result from public.admin_undo_firmware_batch((select batch_id from again limit 1))$$,
  $$values ('fr-test-below', 'reopened'), ('fr-test-norepo', 'changed')$$,
  'undo says which decision no longer held');

-- deleting an entry ----------------------------------------------------------------------------------
create temp table last_batch on commit drop as select * from public.admin_keep_firmware_batch(14.42,
  '[{"id":"fr-test-below","firmware_max":13.60}]');
select lives_ok($$delete from public.firmware_compat where id = 'fr-test-below'$$, 'the entry can be deleted');
select is_empty($$select 1 from public.firmware_reviews where entry_id = 'fr-test-below'$$, 'its decisions go with it');
select throws_ok($$select * from public.admin_undo_firmware_batch((select batch_id from last_batch))$$,
  'P0002', null, 'a batch left without entries is not found');
select is((select count(*)::int from public.admin_audit
            where table_name = 'firmware_reviews' and action = 'delete'), 0, 'the cascade is not audited');
reset role;
set local request.jwt.claims = '';

select * from finish();
rollback;
