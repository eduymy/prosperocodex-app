-- SPEC002 / T1 — GitHub tables, constraints and access control (CA9).
begin;
select plan(13);

select has_table('public', 'github_repos', 'github_repos exists');
select has_table('public', 'github_repo_snapshots', 'github_repo_snapshots exists');
select has_table('public', 'github_candidates', 'github_candidates exists');
select has_column('public', 'documents', 'firmware_source', 'documents.firmware_source exists');

select throws_ok(
  $$insert into public.github_repos (full_name, category) values ('a/b', 'warez')$$,
  '23514', null, 'invalid category is rejected');

insert into public.github_repos (id, full_name, category, sync_error)
values ('00000000-0000-0000-0000-0000000000a1', 'Owner/Repo', 'hen', 'boom');
select throws_ok(
  $$insert into public.github_repos (full_name, category) values ('owner/repo', 'hen')$$,
  '23505', null, 'full_name is unique regardless of case');

select throws_ok(
  $$insert into public.documents (source_kind, external_id, source_url, content_hash, published_at, last_verified_at, firmware_source)
    values ('github', 'x', 'https://example.org', 'h', now(), now(), 'guess')$$,
  '23514', null, 'invalid firmware_source is rejected');

insert into public.github_repo_snapshots (repo_id, stars) values ('00000000-0000-0000-0000-0000000000a1', 5);
insert into public.github_candidates (full_name) values ('someone/candidate');

set local role anon;

select is((select count(*)::int from public.github_repos where full_name = 'Owner/Repo'), 1,
  'anon reads github_repos');
select throws_ok($$select sync_error from public.github_repos$$, '42501', null,
  'anon cannot read github_repos.sync_error');
select is((select count(*)::int from public.github_repo_snapshots
            where repo_id = '00000000-0000-0000-0000-0000000000a1'), 1, 'anon reads snapshots');
select throws_ok($$select full_name from public.github_candidates$$, '42501', null,
  'anon cannot read github_candidates');
select throws_ok($$insert into public.github_repos (full_name, category) values ('x/y', 'hen')$$,
  '42501', null, 'anon cannot insert github_repos');
select lives_ok($$select firmware_source from public.documents$$, 'anon reads documents.firmware_source');

reset role;
select * from finish();
rollback;
