-- SPEC032 / T1 — firmware_signals only returns releases that widen the matrix (CA1, CA2).
begin;
select plan(8);

-- Fixture (rolled back). Every check filters by the su- prefix: local data does not matter.
insert into public.firmware_info (id, latest_firmware, latest_source_url, latest_verified_at, stale_after_days)
values (1, 14.42, 'https://example.org/latest', current_date, 30)
on conflict (id) do update set latest_firmware = excluded.latest_firmware;

insert into public.github_repos (full_name, category, tracked)
select 'su-test/' || r, 'payload', true
  from unnest(array['range', 'upto', 'short', 'open', 'patched', 'from-one']) as r;

insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
select 'su-' || r, r, 'payload', 'su-test/' || r, fmin, fmax, state, 'https://example.org/su', current_date - 10
  from (values
    ('range',    13.60, 14.42, 'works'),
    ('upto',     null,  14.42, 'works'),
    ('short',    1.00,  14.00, 'partial'),
    ('open',     13.60, null,  'works'),
    ('patched',  13.60, 14.42, 'patched'),
    ('from-one', 1.00,  14.42, 'works')
  ) as e (r, fmin, fmax, state);

insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max)
select 'github', 'su-test/' || r || ':release:' || title, 'https://example.org/su/' || r || '/' || title,
       title, 'su', now() - interval '1 day', now(), fmin, fmax
  from (values
    ('range',    'inside',          14.00, 14.42),
    ('range',    'equal',           13.60, 14.42),
    ('range',    'higher-max',      13.60, 14.60),
    ('range',    'lower-min',       12.00, 14.42),
    ('range',    'no-min',          null,  14.42),
    ('range',    'from-14',         14.00, null),
    ('range',    'from-unreleased', 15.00, null),
    ('upto',     'from-1',          1.00,  14.42),
    ('upto',     'equal',           null,  14.42),
    ('upto',     'higher-max',      null,  14.60),
    ('short',    'from-14',         14.00, null),
    ('open',     'closed-higher',   14.00, 15.00),
    ('open',     'from-unreleased', 15.00, null),
    ('open',     'lower-min',       12.00, 14.00),
    ('patched',  'inside',          14.00, 14.42),
    ('patched',  'equal',           13.60, 14.42),
    ('from-one', 'no-min',          null,  14.42)
  ) as d (r, title, fmin, fmax);

-- CA1: only what widens the matrix -----------------------------------------------------------
select results_eq(
  $$select entry_id, title from public.firmware_signals where entry_id like 'su-%'
     order by entry_id collate "C", title collate "C"$$,
  $$values ('su-open', 'lower-min'),
           ('su-patched', 'inside'),
           ('su-range', 'from-unreleased'),
           ('su-range', 'higher-max'),
           ('su-range', 'lower-min'),
           ('su-range', 'no-min'),
           ('su-short', 'from-14'),
           ('su-upto', 'higher-max')$$,
  'covered and equal ranges are not signals; wider ones and patched entries are');

set local role anon;
select is((select count(*)::int from public.firmware_signals where entry_id like 'su-%'), 8,
  'anon reads the view');
reset role;
set local role authenticated;
select is((select count(*)::int from public.firmware_signals where entry_id like 'su-%'), 8,
  'authenticated reads the view');
reset role;

-- CA2: patched entries keep their signals and dismissals still hold ---------------------------
insert into public.firmware_signal_dismissals (entry_id, source_url, reason)
values ('su-patched', 'https://example.org/su/patched/inside', 'test'),
       ('su-range', 'https://example.org/su/range/higher-max', 'test');
select is_empty($$select 1 from public.firmware_signals where entry_id = 'su-patched'$$,
  'a dismissed signal of a patched entry stays dismissed');
select is_empty(
  $$select 1 from public.firmware_signals where entry_id = 'su-range' and title = 'higher-max'$$,
  'a dismissed widening signal stays dismissed');

-- Without the latest firmware an open release has no bound, and nothing else disappears -------
delete from public.firmware_info;
select results_eq(
  $$select entry_id, title from public.firmware_signals where entry_id like 'su-%'
     order by entry_id collate "C", title collate "C"$$,
  $$values ('su-open', 'lower-min'),
           ('su-range', 'from-14'),
           ('su-range', 'from-unreleased'),
           ('su-range', 'lower-min'),
           ('su-range', 'no-min'),
           ('su-short', 'from-14'),
           ('su-upto', 'higher-max')$$,
  'without firmware_info the signals stay');
set local role anon;
select is((select count(*)::int from public.firmware_signals where entry_id like 'su-%'), 7,
  'anon still reads them without firmware_info');
reset role;
set local role authenticated;
select is((select count(*)::int from public.firmware_signals where entry_id like 'su-%'), 7,
  'authenticated still reads them without firmware_info');
reset role;

select * from finish();
rollback;
