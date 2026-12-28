-- SPEC016 / T1 — repo categories in the database (RF1–RF3, RF5, RF8, D5–D9).
-- Additive and backward compatible: the 8 existing categories stay, `store` is added, the fixed CHECK
-- on github_repos.category becomes an FK to repo_categories.
-- Errors: 42501 not admin; 23503 unknown category in alert_settings.release_alert_categories, or a
-- category still used by the alert settings being deleted.

-- RF1: table -----------------------------------------------------------------------------------
create table if not exists public.repo_categories (
  slug       text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 40),
  label      text not null check (length(btrim(label)) between 1 and 60),
  icon       text not null check (icon ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(icon) <= 40),
  hue        int  not null check (hue between 0 and 359),
  keywords   text[] not null default '{}',
  sort_order int  not null default 100,
  enabled    boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Same labels, icons (lucide, kebab-case), hues and order as the code had (SPEC013 D5).
insert into public.repo_categories (slug, label, icon, hue, keywords, sort_order) values
  ('hen',          'HEN',                'cpu',      255, array['hen', 'goldhen', 'etahen'],       10),
  ('exploit',      'Exploits',           'bug',       25, array['exploit', 'jailbreak', 'kernel'], 20),
  ('payload',      'Payloads',           'package',  300, array['payload', 'elfldr'],              30),
  ('game-manager', 'Gestores de juegos', 'gamepad-2', 150, array['launcher', 'game manager'],      40),
  ('emulator',     'Emuladores',         'rocket',    75, array['emulator', 'emu', 'retroarch'],   50),
  ('themes',       'Temas',              'palette',  340, array['theme'],                          60),
  ('network',      'Red',                'network',  205, array['ftp', 'network', 'dns'],          70),
  ('tools',        'Herramientas',       'terminal', 110, array[]::text[],                         80),
  ('store',        'Store',              'store',     45, array['store'],                          90)
on conflict (slug) do nothing;

drop trigger if exists repo_categories_set_updated_at on public.repo_categories;
create trigger repo_categories_set_updated_at before update on public.repo_categories
  for each row execute function public.set_updated_at();

-- RF2: FK instead of the fixed CHECK --------------------------------------------------------------
alter table public.github_repos drop constraint if exists github_repos_category_check;
alter table public.github_repos drop constraint if exists github_repos_category_fkey;
alter table public.github_repos add constraint github_repos_category_fkey
  foreign key (category) references public.repo_categories (slug)
  on update cascade on delete restrict;

-- alert_settings.release_alert_categories: every value must exist; a category used there cannot go.
create or replace function public.alert_settings_check_categories()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  bad text;
begin
  select c into bad
    from unnest(new.release_alert_categories) as c
   where not exists (select 1 from public.repo_categories r where r.slug = c)
   limit 1;
  if bad is not null then
    raise exception 'unknown category % in release_alert_categories', bad using errcode = '23503';
  end if;
  return new;
end;
$$;

drop trigger if exists alert_settings_check_categories on public.alert_settings;
create trigger alert_settings_check_categories
  before insert or update of release_alert_categories on public.alert_settings
  for each row execute function public.alert_settings_check_categories();

create or replace function public.repo_categories_check_delete()
returns trigger
language plpgsql
security definer -- the admin cannot read every column of alert_settings through RLS-free paths
set search_path = ''
as $$
begin
  if exists (select 1 from public.alert_settings where old.slug = any(release_alert_categories)) then
    raise exception 'category % is used in the alert settings', old.slug using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists repo_categories_check_delete on public.repo_categories;
create trigger repo_categories_check_delete
  before delete on public.repo_categories
  for each row execute function public.repo_categories_check_delete();

revoke execute on function public.alert_settings_check_categories() from public, anon, authenticated;
revoke execute on function public.repo_categories_check_delete() from public, anon, authenticated;

-- RLS: public read, admin write, audited -------------------------------------------------------
alter table public.repo_categories enable row level security;
revoke all on public.repo_categories from anon, authenticated;
grant select on public.repo_categories to anon, authenticated;
-- The slug is the key other tables point to: it is set on creation and not edited from the panel.
grant insert (slug, label, icon, hue, keywords, sort_order, enabled),
      update (label, icon, hue, keywords, sort_order, enabled),
      delete
  on public.repo_categories to authenticated;

drop policy if exists repo_categories_public_read on public.repo_categories;
create policy repo_categories_public_read on public.repo_categories
  for select to anon, authenticated using (true);
drop policy if exists repo_categories_admin_insert on public.repo_categories;
create policy repo_categories_admin_insert on public.repo_categories
  for insert to authenticated with check (public.is_admin());
drop policy if exists repo_categories_admin_update on public.repo_categories;
create policy repo_categories_admin_update on public.repo_categories
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists repo_categories_admin_delete on public.repo_categories;
create policy repo_categories_admin_delete on public.repo_categories
  for delete to authenticated using (public.is_admin());

drop trigger if exists repo_categories_admin_audit on public.repo_categories;
create trigger repo_categories_admin_audit after insert or update or delete on public.repo_categories
  for each row execute function public.admin_audit_trigger('slug');

-- RF3: suggestion ------------------------------------------------------------------------------
-- Text is lower-cased and every run of non-alphanumerics becomes one space, so `-`, `_`, `/` and `.`
-- separate words (`ps5-store` contains `store`) and a keyword matches whole words only
-- (`emu` is not in "emulsion"; `game manager` is also in "game-manager").
-- Name and topics beat the description; then the lowest sort_order. At most one row.
create or replace function public.category_match(full_name text, description text, topics text[])
returns table (slug text, keyword text, in_name boolean)
language sql
stable
set search_path = ''
as $$
  with txt as (
    select ' ' || btrim(regexp_replace(lower(coalesce(full_name, '') || ' '
                                              || coalesce(array_to_string(topics, ' '), '')),
                                       '[^a-z0-9]+', ' ', 'g')) || ' ' as strong,
           ' ' || btrim(regexp_replace(lower(coalesce(description, '')), '[^a-z0-9]+', ' ', 'g')) || ' ' as weak
  ),
  kw as (
    select c.slug, c.sort_order,
           btrim(regexp_replace(lower(k), '[^a-z0-9]+', ' ', 'g')) as kw
      from public.repo_categories c, unnest(c.keywords) as k
     where c.enabled
  )
  select kw.slug, kw.kw, position(' ' || kw.kw || ' ' in txt.strong) > 0
    from kw cross join txt
   where kw.kw <> ''
     and (position(' ' || kw.kw || ' ' in txt.strong) > 0
          or position(' ' || kw.kw || ' ' in txt.weak) > 0)
   order by 3 desc, kw.sort_order, kw.slug, kw.kw
   limit 1;
$$;

create or replace function public.suggest_category(full_name text, description text, topics text[])
returns text
language sql
stable
set search_path = ''
as $$
  select m.slug from public.category_match(full_name, description, topics) m;
$$;

grant execute on function public.category_match(text, text, text[]) to anon, authenticated;
grant execute on function public.suggest_category(text, text, text[]) to anon, authenticated;

-- D9: preview of the reclassification (admin, read-only) -----------------------------------------
-- Tracked repos whose suggested category differs from the current one. No match = no proposal.
create or replace function public.admin_category_suggestions()
returns table (repo_id uuid, full_name text, current_category text, suggested_category text,
               matched_keyword text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
    select r.id, r.full_name, r.category, m.slug, m.keyword
      from public.github_repos r
     cross join lateral public.category_match(r.full_name, r.description, r.topics) m
     where r.tracked and m.slug <> r.category
     order by (m.slug = 'store') desc, lower(r.full_name);
end;
$$;

-- RF5: apply, only the requested ids ------------------------------------------------------------
create or replace function public.admin_apply_category_suggestions(repo_ids uuid[])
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
  update public.github_repos r
     set category = s.suggested_category
    from public.admin_category_suggestions() s
   where r.id = s.repo_id and r.id = any(repo_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.admin_category_suggestions() from public, anon;
revoke execute on function public.admin_apply_category_suggestions(uuid[]) from public, anon;
grant execute on function public.admin_category_suggestions() to authenticated;
grant execute on function public.admin_apply_category_suggestions(uuid[]) to authenticated;

-- RF8: discovery query ---------------------------------------------------------------------------
insert into public.github_text_queries (query) values ('ps5 store in:name,description')
on conflict do nothing;
