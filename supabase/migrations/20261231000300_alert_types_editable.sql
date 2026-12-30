-- SPEC033 / T1 — alert types editable from the panel (RF1, RF3, RNF1, RNF3).
-- Additive and backward compatible: the 8 current types stay, the 3 new ones are born disabled (D6,
-- the deployed web cannot draw them yet) and active_alerts only gains two columns at the end.
-- Errors: AL001 a built-in alert type cannot be deleted.

-- RF1: columns ---------------------------------------------------------------------------------
-- priority: lower wins (D2); weight only decides how high the alert shows.
alter table public.alert_types
  add column if not exists priority int     not null default 100,
  add column if not exists icon     text    not null default 'bell',
  add column if not exists tone     text    not null default 'neutral',
  add column if not exists phrases  text[]  not null default '{}',
  add column if not exists builtin  boolean not null default false;

alter table public.alert_types drop constraint if exists alert_types_type_check;
alter table public.alert_types add constraint alert_types_type_check
  check (type ~ '^[a-z0-9]+([_-][a-z0-9]+)*$' and length(type) <= 40);
alter table public.alert_types drop constraint if exists alert_types_label_check;
alter table public.alert_types add constraint alert_types_label_check
  check (length(btrim(label)) between 1 and 60);
alter table public.alert_types drop constraint if exists alert_types_priority_check;
alter table public.alert_types add constraint alert_types_priority_check check (priority > 0);
alter table public.alert_types drop constraint if exists alert_types_icon_check;
alter table public.alert_types add constraint alert_types_icon_check
  check (icon ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(icon) <= 40);
alter table public.alert_types drop constraint if exists alert_types_tone_check;
alter table public.alert_types add constraint alert_types_tone_check
  check (tone in ('success', 'warning', 'neutral', 'danger'));

-- Starting values of the 8 built-in types -------------------------------------------------------
-- Tones and lucide icons as the web draws them today. Labels, keywords and weights are kept (they
-- may have been edited in the panel).
update public.alert_types t
   set priority = v.priority, icon = v.icon, tone = v.tone, builtin = true
  from (values
    ('warning',  1,  'triangle-alert', 'danger'),
    ('firmware', 2,  'cpu',            'warning'),
    ('patch',    3,  'wrench',         'warning'),
    ('dns',      7,  'globe',          'neutral'),
    ('exploit',  8,  'bug',            'success'),
    ('new_app',  9,  'sparkles',       'success'),
    ('release',  10, 'tag',            'neutral'),
    ('video',    11, 'circle-play',    'neutral')
  ) as v(type, priority, icon, tone)
 where t.type = v.type;

update public.alert_types set label = 'Jailbreak y exploits'
 where type = 'exploit' and label = 'Exploit o HEN';

-- D9: phrases that are looked at before the keywords of every type.
update public.alert_types
   set phrases = array['jailbreak released', 'jailbreak has arrived', 'jailbreak is out', 'jailbreak is here',
                     'jailbreak {fw} is out', 'jailbreak {fw} is here', 'exploit is public']
 where type = 'exploit' and phrases = '{}';

-- D1, D6: the 3 new types, disabled until the new web is in production.
insert into public.alert_types (type, label, weight, keywords, enabled, priority, icon, tone) values
  ('guide', 'Guías y tutoriales', 0.9,
     array['guide', 'how to', 'tutorial', 'setup', 'explained', 'walkthrough', 'step by step'],
     false, 4, 'book-open', 'neutral'),
  ('games', 'Emuladores y juegos', 1.0,
     array['emulator', 'emulation', 'ps5sx3', 'native port', 'recomp', 'decomp'],
     false, 5, 'gamepad-2', 'neutral'),
  ('hen', 'HEN y kstuff', 1.1,
     array['hen', 'kstuff', 'etahen', 'nexhen', 'onionhen', 'aniketoshen', 'homebrew enabler'],
     false, 6, 'cpu', 'success')
on conflict (type) do nothing;

-- D4: the built-in types are assigned by the ingest itself and cannot be deleted. Deleting any other
-- type does not delete its alerts (the FK cascade would lose `hidden`): they move to the built-in type
-- of their origin, inactive so they stop showing (RF3), and the next ingest classifies and reactivates
-- them. security definer: the admin may only update alerts.hidden. RLS filters the rows before this
-- trigger fires, so only an admin reaches it.
create or replace function public.alert_types_check_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.builtin then
    raise exception 'alert type % is built in and cannot be deleted (disable it instead)', old.type
      using errcode = 'AL001';
  end if;
  update public.alerts
     set type = case origin
                  when 'youtube' then 'video'
                  when 'github' then 'release'
                  when 'catalog' then 'new_app'
                  else 'firmware'
                end,
         active = false
   where type = old.type;
  return old;
end;
$$;

drop trigger if exists alert_types_check_delete on public.alert_types;
create trigger alert_types_check_delete
  before delete on public.alert_types
  for each row execute function public.alert_types_check_delete();

revoke execute on function public.alert_types_check_delete() from public, anon, authenticated;

-- RNF3: the admin creates, edits and deletes; type and builtin are never edited from the panel.
-- Public read (anon) is already granted on the whole table. The audit trigger of SPEC006 already
-- covers insert, update and delete.
grant insert (type, label, weight, keywords, enabled, priority, icon, tone, phrases),
      update (priority, icon, tone, phrases),
      delete
  on public.alert_types to authenticated;

drop policy if exists alert_types_admin_insert on public.alert_types;
create policy alert_types_admin_insert on public.alert_types
  for insert to authenticated with check (public.is_admin());
drop policy if exists alert_types_admin_delete on public.alert_types;
create policy alert_types_admin_delete on public.alert_types
  for delete to authenticated using (public.is_admin());

-- RF5: icon and tone at the end of active_alerts (same columns, same order, same grants) --------
create or replace view public.active_alerts with (security_invoker = true) as
select
  a.id,
  a.type,
  t.label,
  a.origin,
  a.title,
  a.source_name,
  a.source_url,
  a.published_at,
  a.expires_at,
  a.firmware_min,
  a.firmware_max,
  (t.weight * power(0.5, greatest(0, extract(epoch from now() - a.published_at) / 3600)
                         / s.half_life_hours))::numeric(8, 4) as alert_score,
  c.image_url,
  t.icon,
  t.tone
from public.alerts a
join public.alert_types t on t.type = a.type
cross join public.alert_settings s
left join public.catalog_apps c on c.id = a.catalog_app_id
where a.active
  and not a.hidden
  and a.expires_at > now()
  and t.enabled;
