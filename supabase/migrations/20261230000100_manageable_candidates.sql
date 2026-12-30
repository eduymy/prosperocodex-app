-- SPEC030 / T1 — manageable candidates (RF1–RF4, RF6, D2, D3, D5–D7, D9, D10).
-- Additive and backward compatible: the published web and workers keep working. New candidate state
-- `held` ("en espera"): the published web only lists pending/approved/ignored, so held ones are not
-- counted or shown there. No rule is applied to existing candidates here: the workers do it by
-- calling recompute_candidate_queue() and follow_catalog_apps().
-- Errors: 42501 not admin; 22023 invalid argument; P0002 batch not found; 55000 batch already undone.

-- 1. Origin of a followed repo, and state of its content read (D8, D10) ----------------------------
alter table public.github_repos
  add column if not exists origin text not null default 'manual'
    check (origin in ('manual', 'candidate', 'catalog')),
  add column if not exists followed_at       timestamptz,
  add column if not exists content_read_at   timestamptz,  -- last full read of README and releases
  add column if not exists content_signature text;         -- what GitHub looked like then (worker)

update public.github_repos r
   set origin = 'candidate', followed_at = coalesce(c.reviewed_at, r.created_at)
  from public.github_candidates c
 where lower(c.full_name) = lower(r.full_name) and c.state = 'approved' and r.followed_at is null;
update public.github_repos set followed_at = created_at where followed_at is null;

create or replace function public.github_repos_follow()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.tracked and new.followed_at is null then
      new.followed_at := now();
    end if;
  elsif new.tracked is distinct from old.tracked then
    -- An untracked repo loses its documents, so following it again reads everything.
    new.content_read_at := null;
    new.content_signature := null;
    if new.tracked then
      new.followed_at := now();
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.github_repos_follow() from public, anon, authenticated;
drop trigger if exists github_repos_follow on public.github_repos;
create trigger github_repos_follow before insert or update on public.github_repos
  for each row execute function public.github_repos_follow();

-- anon: only `origin`, which the radar view (security invoker) needs.
grant select (origin) on public.github_repos to anon;
grant insert (origin), update (origin) on public.github_repos to authenticated;

-- 2. "En espera" (D2, D9) -------------------------------------------------------------------------
alter table public.github_candidates
  add column if not exists held_reason        text,
  -- Store or download app of the catalog (D5): queued without minimum of stars.
  add column if not exists catalog_exception  boolean not null default false,
  -- Its description in the catalog is a lure (D9), whatever GitHub says.
  add column if not exists catalog_lure       boolean not null default false,
  -- Last time the worker asked GitHub for stars and description.
  add column if not exists metrics_checked_at timestamptz;

alter table public.github_candidates drop constraint if exists github_candidates_state_check;
alter table public.github_candidates add constraint github_candidates_state_check
  check (state in ('pending', 'approved', 'ignored', 'held'));
alter table public.github_candidates drop constraint if exists github_candidates_held_reason_check;
alter table public.github_candidates add constraint github_candidates_held_reason_check
  check ((state = 'held') = (held_reason is not null)
         and (held_reason is null or held_reason in ('stars', 'lure', 'unknown')));

create index if not exists github_candidates_state_idx on public.github_candidates (state);

-- The functions that move a candidate out of `held` (old and new) need not know about the reason.
create or replace function public.github_candidates_held_reason()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.state <> 'held' then
    new.held_reason := null;
  elsif new.held_reason is null then
    new.held_reason := 'unknown';
  end if;
  return new;
end;
$$;

revoke execute on function public.github_candidates_held_reason() from public, anon, authenticated;
drop trigger if exists github_candidates_held_reason on public.github_candidates;
create trigger github_candidates_held_reason before insert or update on public.github_candidates
  for each row execute function public.github_candidates_held_reason();

-- 3. Settings (D2, D5, D9) ------------------------------------------------------------------------
-- Lower case, accents folded, every run of other characters one space: terms match whole words.
create or replace function public.match_normalize(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select ' ' || btrim(regexp_replace(translate(lower(coalesce(value, '')), 'áàäéèëíìïóòöúùüñç',
                                               'aaaeeeiiiooouuunc'), '[^a-z0-9]+', ' ', 'g')) || ' ';
$$;

-- First of `terms` found in `value`, or null.
create or replace function public.first_match_term(value text, terms text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select t.term
    from unnest(terms) with ordinality as t(term, n)
   where length(btrim(public.match_normalize(t.term))) > 0
     and position(public.match_normalize(t.term) in public.match_normalize(value)) > 0
   order by t.n
   limit 1;
$$;

-- At most 100 terms of 3 to 100 characters, counted after normalizing (a shorter one matches
-- almost anything).
create or replace function public.valid_match_terms(terms text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(terms) <= 100
     and not exists (select 1 from unnest(terms) as t
                      where t is null or length(t) > 100
                         or length(btrim(public.match_normalize(t))) < 3);
$$;

revoke execute on function public.match_normalize(text) from public, anon;
revoke execute on function public.first_match_term(text, text[]) from public, anon;
revoke execute on function public.valid_match_terms(text[]) from public, anon;
grant execute on function public.match_normalize(text) to authenticated;
grant execute on function public.first_match_term(text, text[]) to authenticated;
grant execute on function public.valid_match_terms(text[]) to authenticated;

-- `min_stars` (10) keeps filtering the GitHub search; `queue_min_stars` decides who reaches the queue.
alter table public.github_discovery_settings
  add column if not exists queue_min_stars int not null default 50
    check (queue_min_stars between 0 and 100000),
  add column if not exists sensitive_terms text[] not null default array[
    'store', 'storefront', 'shop', 'tienda', 'debrid', 'real debrid', 'realdebrid', 'alldebrid',
    'torbox', 'premiumize', 'torrent', 'torrents', 'p2p', 'soulseek', 'downloader',
    'download manager', 'download games', 'downloads games', 'download titles', 'dlpsgame',
    'pkg zone'],
  add column if not exists lure_phrases text[] not null default array[
    'pre-configured environment', 'preconfigured environment', 'pre-configured setup',
    'preconfigured setup'];

alter table public.github_discovery_settings drop constraint if exists github_discovery_settings_terms_check;
alter table public.github_discovery_settings add constraint github_discovery_settings_terms_check
  check (public.valid_match_terms(sensitive_terms) and public.valid_match_terms(lure_phrases));

-- RLS and audit of the table already exist (20261220000100_admin).
grant update (queue_min_stars, sensitive_terms, lure_phrases)
  on public.github_discovery_settings to authenticated;

-- 4. Queue rules ----------------------------------------------------------------------------------
-- Only pending and held candidates move. Order: lure, catalog exception, unknown stars, minimum.
-- security definer: it also writes `held_reason`; callable by the workers and the admin.
create or replace function public.recompute_candidate_queue()
returns table (queued int, held int)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
  with cfg as (
    select s.queue_min_stars, s.lure_phrases from public.github_discovery_settings s where s.id = 1
  ),
  decided as (
    select c.id, c.state as old_state,
           case
             when c.catalog_lure or public.first_match_term(c.description, cfg.lure_phrases) is not null then 'lure'
             when c.catalog_exception then null
             when c.stars is null then 'unknown'
             when c.stars < cfg.queue_min_stars then 'stars'
           end as reason
      from public.github_candidates c cross join cfg
     where c.state in ('pending', 'held')
  ),
  moved as (
    update public.github_candidates c
       set state = case when d.reason is null then 'pending' else 'held' end,
           held_reason = d.reason
      from decided d
     where c.id = d.id
       and c.state in ('pending', 'held')
       and (c.state, c.held_reason)
           is distinct from (case when d.reason is null then 'pending' else 'held' end, d.reason)
    returning d.old_state, c.state as new_state
  )
  select count(*) filter (where old_state = 'held' and new_state = 'pending')::int,
         count(*) filter (where old_state = 'pending' and new_state = 'held')::int
    from moved;
end;
$$;

revoke execute on function public.recompute_candidate_queue() from public, anon;
grant execute on function public.recompute_candidate_queue() to authenticated;

create or replace function public.github_discovery_settings_recompute()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.queue_min_stars, new.lure_phrases) is distinct from (old.queue_min_stars, old.lure_phrases) then
    perform public.recompute_candidate_queue();
  end if;
  return null;
end;
$$;

revoke execute on function public.github_discovery_settings_recompute() from public, anon, authenticated;
drop trigger if exists github_discovery_settings_recompute on public.github_discovery_settings;
create trigger github_discovery_settings_recompute
  after update on public.github_discovery_settings
  for each row execute function public.github_discovery_settings_recompute();

-- 5. "Juegos y ports" and the catalog categories (D6) ---------------------------------------------
insert into public.repo_categories (slug, label, icon, hue, keywords, sort_order) values
  ('games', 'Juegos y ports', 'gamepad-2', 175, array['game port', 'source port', 'homebrew game'], 45)
on conflict (slug) do nothing;

-- `repo_category` null (its category was deleted) falls back to 'tools'. `sensitive`: never followed
-- on its own (D5).
create table if not exists public.catalog_category_map (
  catalog_category text primary key check (catalog_category = lower(btrim(catalog_category))),
  repo_category    text references public.repo_categories (slug) on update cascade on delete set null,
  sensitive        boolean not null default false
);

insert into public.catalog_category_map (catalog_category, repo_category, sensitive) values
  ('console-ports', 'games', false), ('pc-ports', 'games', false), ('homebrew-games', 'games', false),
  ('emulators', 'emulator', false), ('utilities', 'tools', false), ('tools', 'tools', false),
  ('video', 'tools', false), ('music', 'tools', false), ('streaming', 'tools', false),
  ('ai', 'tools', false), ('showcases', 'tools', false), ('store', 'store', true)
on conflict (catalog_category) do nothing;

alter table public.catalog_category_map enable row level security;
revoke all on public.catalog_category_map from anon, authenticated;
grant select on public.catalog_category_map to authenticated;
drop policy if exists catalog_category_map_admin_select on public.catalog_category_map;
create policy catalog_category_map_admin_select on public.catalog_category_map
  for select to authenticated using (public.is_admin());

-- Automatic following of ProsperoStore (D1, D5, D9, D10). Workers only. Idempotent; one row per app
-- with a source repo. Results: followed | already_tracked | unfollowed (the repo exists and is not
-- tracked: never again) | ignored | held_lure | queued_sensitive | invalid.
create or replace function public.follow_catalog_apps()
returns table (full_name text, result text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  cfg      public.github_discovery_settings;
  app      record;
  cand     public.github_candidates;
  repo     text;
  is_tracked boolean;
  category text;
  is_sensitive boolean;
  is_lure  boolean;
  outcome  text;
begin
  select * into cfg from public.github_discovery_settings s where s.id = 1;

  for app in
    select a.name, a.description, a.category, a.source_repo, a.source_id
      from public.catalog_apps a
      join public.catalog_sources s on s.id = a.source_id
     where s.enabled and s.kind = 'prosperostore' and a.source_repo is not null
     -- Lures and sensitive apps first: a repo with one of them is not followed by another of its apps.
     order by (public.first_match_term(a.description, cfg.lure_phrases) is not null
               or exists (select 1 from public.catalog_category_map m
                        where m.catalog_category = lower(a.category) and m.sensitive)
               or public.first_match_term(concat_ws(' . ', a.name, a.description, a.source_repo),
                                          cfg.sensitive_terms) is not null) desc,
              a.source_id, a.app_key
  loop
    repo := regexp_replace(regexp_replace(app.source_repo, '^https://github\.com/|/+$', '', 'g'),
                           '\.git$', '');
    if repo !~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}$' then
      full_name := repo; result := 'invalid';
      return next;
      continue;
    end if;

    select * into cand from public.github_candidates c where lower(c.full_name) = lower(repo);
    select r.tracked into is_tracked from public.github_repos r where lower(r.full_name) = lower(repo);

    is_lure := coalesce(cand.catalog_lure, false)
            or public.first_match_term(app.description, cfg.lure_phrases) is not null
            or public.first_match_term(cand.description, cfg.lure_phrases) is not null;
    is_sensitive := coalesce(cand.catalog_exception, false)
      or exists (select 1 from public.catalog_category_map m
                  where m.catalog_category = lower(app.category) and m.sensitive)
      or public.first_match_term(concat_ws(' . ', app.name, app.description, repo, cand.description),
                                 cfg.sensitive_terms) is not null;

    if is_tracked then
      outcome := 'already_tracked';
    elsif is_tracked is false then
      outcome := 'unfollowed';
    elsif cand.state = 'ignored' then
      outcome := 'ignored';
    elsif is_lure or is_sensitive then
      outcome := case when is_lure then 'held_lure' else 'queued_sensitive' end;
      insert into public.github_candidates as c
        (full_name, description, html_url, matched_by, sensitive, catalog_exception, catalog_lure,
         state, held_reason)
      values (repo, app.description, 'https://github.com/' || repo, array['catalog:' || app.source_id],
              is_sensitive, is_sensitive, is_lure,
              case when is_lure then 'held' else 'pending' end, case when is_lure then 'lure' end)
      on conflict (lower(full_name)) do update set
        description = coalesce(c.description, excluded.description),
        sensitive = c.sensitive or excluded.sensitive,
        catalog_exception = c.catalog_exception or excluded.catalog_exception,
        catalog_lure = c.catalog_lure or excluded.catalog_lure,
        state = excluded.state, held_reason = excluded.held_reason
      where c.state in ('pending', 'held')
        and (c.description is null and excluded.description is not null
             or (c.sensitive or excluded.sensitive) is distinct from c.sensitive
             or (c.catalog_exception or excluded.catalog_exception) is distinct from c.catalog_exception
             or (c.catalog_lure or excluded.catalog_lure) is distinct from c.catalog_lure
             or (c.state, c.held_reason) is distinct from (excluded.state, excluded.held_reason));
    else
      select m.repo_category into category from public.catalog_category_map m
       where m.catalog_category = lower(app.category);
      if category is null or not exists (select 1 from public.repo_categories k
                                          where k.slug = category and k.enabled) then
        category := 'tools';
      end if;
      insert into public.github_repos (full_name, category, description, html_url, tracked, origin)
      values (repo, category, app.description, 'https://github.com/' || repo, true, 'catalog')
      on conflict (lower(full_name)) do nothing;
      outcome := 'followed';
    end if;

    if outcome in ('followed', 'already_tracked') then
      update public.github_candidates c
         set state = 'approved', ignored_reason = null, reviewed_at = now(), reviewed_by = null
       where lower(c.full_name) = lower(repo) and c.state in ('pending', 'held');
    end if;

    full_name := repo; result := outcome;
    return next;
  end loop;
end;
$$;

revoke execute on function public.follow_catalog_apps() from public, anon, authenticated;

-- Approving by hand records the origin (same signature, errors and grants).
create or replace function public.admin_approve_candidate(candidate_id uuid, category text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cand public.github_candidates;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select * into cand from public.github_candidates where id = candidate_id;
  if not found then
    raise exception 'candidate % not found', candidate_id using errcode = 'P0002';
  end if;

  insert into public.github_repos (full_name, category, description, html_url, tracked, origin)
  values (cand.full_name, category, cand.description, cand.html_url, true, 'candidate')
  on conflict (lower(full_name)) do update
    set category = excluded.category, tracked = true,
        origin = case when github_repos.tracked then github_repos.origin else 'candidate' end;

  update public.github_candidates
     set state = 'approved', ignored_reason = null, reviewed_at = now(), reviewed_by = auth.uid()
   where id = candidate_id;
end;
$$;

-- Ignoring one by one also takes held candidates: a sensitive one never goes in a batch. Otherwise as
-- in 20261228000700 (same signature, errors and grants).
create or replace function public.admin_ignore_candidates(ids uuid[], reason text)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if reason is null or length(btrim(reason)) = 0 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  update public.github_candidates
     set state = 'ignored', ignored_reason = btrim(reason), reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = any(ids) and state in ('pending', 'held');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- 6. Batches (D3) ---------------------------------------------------------------------------------
create table if not exists public.candidate_batches (
  id         uuid primary key default gen_random_uuid(),
  action     text not null check (action in ('approve', 'ignore')),
  reason     text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  undone_at  timestamptz,
  undone_by  uuid references auth.users (id) on delete set null
);

-- What each candidate and its repo looked like before the batch.
create table if not exists public.candidate_batch_items (
  batch_id                uuid not null references public.candidate_batches (id) on delete cascade,
  candidate_id            uuid not null references public.github_candidates (id) on delete cascade,
  previous_state          text not null,
  previous_held_reason    text,
  previous_ignored_reason text,
  previous_reviewed_at    timestamptz,
  previous_reviewed_by    uuid,
  previous_tracked        boolean,  -- null: the repo did not exist
  previous_category       text,
  previous_origin         text,
  primary key (batch_id, candidate_id)
);

alter table public.candidate_batches      enable row level security;
alter table public.candidate_batch_items  enable row level security;
revoke all on public.candidate_batches, public.candidate_batch_items from anon, authenticated;
-- Read only for the admin: only the functions below write.
grant select on public.candidate_batches, public.candidate_batch_items to authenticated;
drop policy if exists candidate_batches_admin_select on public.candidate_batches;
create policy candidate_batches_admin_select on public.candidate_batches
  for select to authenticated using (public.is_admin());
drop policy if exists candidate_batch_items_admin_select on public.candidate_batch_items;
create policy candidate_batch_items_admin_select on public.candidate_batch_items
  for select to authenticated using (public.is_admin());

-- items: [{"id": uuid, "category": slug}, ...], 1 to 100. One row back per distinct id:
-- approved | already_resolved | sensitive | invalid_category | not_found.
-- batch_id is null on every row when nothing was approved.
create or replace function public.admin_approve_batch(items jsonb)
returns table (batch_id uuid, candidate_id uuid, full_name text, result text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  item   record;
  cand   public.github_candidates;
  repo   public.github_repos;
  batch  uuid := gen_random_uuid();
  opened boolean := false;
  rows   jsonb := '[]';
  outcome text;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if items is null or jsonb_typeof(items) <> 'array' then
    raise exception 'items must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(items) not between 1 and 100 then
    raise exception 'between 1 and 100 items' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(items) as e
              where coalesce(e ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'every item needs a candidate id' using errcode = '22023';
  end if;

  for item in
    select distinct on ((e.value ->> 'id')::uuid)
           (e.value ->> 'id')::uuid as id, e.value ->> 'category' as category, e.n
      from jsonb_array_elements(items) with ordinality as e(value, n)
     order by (e.value ->> 'id')::uuid, e.n
  loop
    select * into cand from public.github_candidates c where c.id = item.id for update;
    if not found then
      outcome := 'not_found';
    elsif cand.state not in ('pending', 'held') then
      outcome := 'already_resolved';
    elsif cand.sensitive then
      outcome := 'sensitive';
    elsif not exists (select 1 from public.repo_categories k where k.slug = item.category and k.enabled) then
      outcome := 'invalid_category';
    else
      if not opened then
        insert into public.candidate_batches (id, action, created_by) values (batch, 'approve', auth.uid());
        opened := true;
      end if;
      select * into repo from public.github_repos r where lower(r.full_name) = lower(cand.full_name) for update;
      insert into public.candidate_batch_items values
        (batch, cand.id, cand.state, cand.held_reason, cand.ignored_reason, cand.reviewed_at,
         cand.reviewed_by, repo.tracked, repo.category, repo.origin);
      perform public.admin_approve_candidate(cand.id, item.category);
      outcome := 'approved';
    end if;
    rows := rows || jsonb_build_object('n', item.n, 'id', item.id, 'name', cand.full_name, 'result', outcome);
  end loop;

  return query
    select case when opened then batch end, (e ->> 'id')::uuid, e ->> 'name', e ->> 'result'
      from jsonb_array_elements(rows) as e
     order by (e ->> 'n')::int;
end;
$$;

-- Same, ignoring: ignored | already_resolved | sensitive | not_found.
create or replace function public.admin_ignore_batch(ids uuid[], reason text)
returns table (batch_id uuid, candidate_id uuid, full_name text, result text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  item   record;
  cand   public.github_candidates;
  batch  uuid := gen_random_uuid();
  opened boolean := false;
  rows   jsonb := '[]';
  outcome text;
  why    text := btrim(coalesce(reason, ''));
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if why = '' or length(why) > 300 then
    raise exception 'a reason of 1 to 300 characters is required' using errcode = '22023';
  end if;
  if ids is null or cardinality(ids) not between 1 and 100 or array_position(ids, null) is not null then
    raise exception 'between 1 and 100 ids' using errcode = '22023';
  end if;

  for item in
    select u.id, min(u.n) as n from unnest(ids) with ordinality as u(id, n) group by u.id order by u.id
  loop
    select * into cand from public.github_candidates c where c.id = item.id for update;
    if not found then
      outcome := 'not_found';
    elsif cand.state not in ('pending', 'held') then
      outcome := 'already_resolved';
    elsif cand.sensitive then
      outcome := 'sensitive';
    else
      if not opened then
        insert into public.candidate_batches (id, action, reason, created_by)
        values (batch, 'ignore', why, auth.uid());
        opened := true;
      end if;
      insert into public.candidate_batch_items values
        (batch, cand.id, cand.state, cand.held_reason, cand.ignored_reason, cand.reviewed_at,
         cand.reviewed_by, null, null, null);
      update public.github_candidates c
         set state = 'ignored', ignored_reason = why, reviewed_at = now(), reviewed_by = auth.uid()
       where c.id = cand.id;
      outcome := 'ignored';
    end if;
    rows := rows || jsonb_build_object('n', item.n, 'id', item.id, 'name', cand.full_name, 'result', outcome);
  end loop;

  return query
    select case when opened then batch end, (e ->> 'id')::uuid, e ->> 'name', e ->> 'result'
      from jsonb_array_elements(rows) as e
     order by (e ->> 'n')::int;
end;
$$;

-- reopened | changed (decided again since the batch: left as it is). An approved candidate gets its
-- repo back as it was; one the batch created stays untracked.
create or replace function public.admin_undo_batch(batch uuid)
returns table (candidate_id uuid, full_name text, result text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  head public.candidate_batches;
  item public.candidate_batch_items;
  cand public.github_candidates;
  done text;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select * into head from public.candidate_batches b where b.id = batch for update;
  if not found then
    raise exception 'batch % not found', batch using errcode = 'P0002';
  end if;
  if head.undone_at is not null then
    raise exception 'batch % is already undone', batch using errcode = '55000';
  end if;
  done := case head.action when 'approve' then 'approved' else 'ignored' end;

  for item in select * from public.candidate_batch_items i where i.batch_id = batch order by i.candidate_id
  loop
    select * into cand from public.github_candidates c where c.id = item.candidate_id for update;
    candidate_id := cand.id;
    full_name := cand.full_name;
    if cand.state <> done or cand.reviewed_at is distinct from head.created_at then
      result := 'changed';
      return next;
      continue;
    end if;

    update public.github_candidates c
       set state = item.previous_state, held_reason = item.previous_held_reason,
           ignored_reason = item.previous_ignored_reason, reviewed_at = item.previous_reviewed_at,
           reviewed_by = item.previous_reviewed_by
     where c.id = cand.id;

    if head.action = 'approve' then
      update public.github_repos r
         set tracked = coalesce(item.previous_tracked, false),
             category = coalesce(item.previous_category, r.category),
             origin = coalesce(item.previous_origin, r.origin)
       where lower(r.full_name) = lower(cand.full_name);
    end if;
    result := 'reopened';
    return next;
  end loop;

  update public.candidate_batches b set undone_at = now(), undone_by = auth.uid() where b.id = batch;
end;
$$;

revoke execute on function public.admin_approve_batch(jsonb) from public, anon;
revoke execute on function public.admin_ignore_batch(uuid[], text) from public, anon;
revoke execute on function public.admin_undo_batch(uuid) from public, anon;
grant execute on function public.admin_approve_batch(jsonb) to authenticated;
grant execute on function public.admin_ignore_batch(uuid[], text) to authenticated;
grant execute on function public.admin_undo_batch(uuid) to authenticated;

-- 7. Radar (D7) -----------------------------------------------------------------------------------
-- As in 20261229000100, plus: a repo followed by the catalog with no range anywhere is left out, so
-- it is neither in radar_unranged() nor in the admin queue of repos without a range.
create or replace view public.radar_detected with (security_invoker = true) as
select
  r.full_name                       as repo_full_name,
  split_part(r.full_name, '/', 2)   as name,
  c.slug                            as kind,
  d.firmware_min,
  d.firmware_max,
  d.source_url,
  d.published_at,
  d.firmware_source,
  d.id                              as document_id,
  case when d.id is null then 'none' else d.origin end as origin,
  c.label                           as kind_label,
  c.sort_order                      as kind_order,
  r.latest_release_tag,
  r.latest_release_at,
  case when d.origin = 'release'
       then coalesce(public.document_release_tag(d.id) = r.latest_release_tag, false)
  end                               as from_latest_release
from public.github_repos r
join public.repo_categories c on c.slug = r.category
left join lateral (
  select x.* from (
    select 'release'::text as origin, rel.*
      from (select dd.id, dd.firmware_min, dd.firmware_max, dd.source_url, dd.published_at,
                   dd.firmware_source
              from public.documents dd
             where dd.source_kind = 'github'
               and split_part(dd.external_id, ':', 1) = lower(r.full_name)
               and split_part(dd.external_id, ':', 2) = 'release'
               and dd.status = 'active'
               and (dd.firmware_min is not null or dd.firmware_max is not null)
               and public.banned_domain(dd.source_url) is null
             order by dd.published_at desc nulls last, dd.id
             limit 1) rel
    union all
    select 'readme'::text, rd.*
      from (select dd.id, dd.firmware_min, dd.firmware_max, dd.source_url, dd.published_at,
                   dd.firmware_source
              from public.documents dd
             where dd.source_kind = 'github'
               and dd.external_id = lower(r.full_name) || ':readme'
               and dd.status = 'active'
               and (dd.firmware_min is not null or dd.firmware_max is not null)
               and public.banned_domain(dd.source_url) is null
             limit 1) rd
  ) x
  order by (x.origin = 'release') desc
  limit 1
) d on true
where r.tracked
  and not r.archived
  and (d.id is not null or r.origin <> 'catalog')
  and not exists (select 1 from public.firmware_compat fc
                   where lower(fc.repo_full_name) = lower(r.full_name))
  and not public.firmware_detected_dismissed(r.full_name, d.id);

-- 8. What several hundred followed repos need ------------------------------------------------------
-- A document whose firmware request failed goes behind the others, or a few that always fail would
-- spend the daily limit of calls.
alter table public.documents add column if not exists llm_failed_at timestamptz;

-- Ranking sparklines: the last snapshot of each UTC day of every followed repo, as one JSON array (a
-- week of snapshots of 400 repos is over 11,000 rows, eleven pages of the API).
create or replace function public.repo_daily_snapshots(days int)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('full_name', x.full_name, 'captured_at', x.captured_at,
                                               'stars', x.stars, 'commits_30d', x.commits_30d)
                            order by x.full_name, x.captured_at), '[]'::jsonb)
    from (select distinct on (r.id, (s.captured_at at time zone 'UTC')::date)
                 r.full_name, s.captured_at, s.stars, s.commits_30d
            from public.github_repos r
            join public.github_repo_snapshots s on s.repo_id = r.id
           where r.tracked
             and s.captured_at >= now() - make_interval(days => least(greatest(days, 1), 90))
           order by r.id, (s.captured_at at time zone 'UTC')::date, s.captured_at desc) x;
$$;

revoke execute on function public.repo_daily_snapshots(int) from public;
grant execute on function public.repo_daily_snapshots(int) to anon, authenticated;
