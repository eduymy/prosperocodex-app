-- SPEC013 / T1 — public icon of a catalog app (D9). Backwards compatible: one nullable column,
-- and image_url added at the end of active_alerts (same columns, same order, same grants).
alter table public.catalog_apps add column if not exists image_url text;

alter table public.catalog_apps drop constraint if exists catalog_apps_image_url_host;
alter table public.catalog_apps add constraint catalog_apps_image_url_host
  check (image_url is null or image_url like 'https://raw.githubusercontent.com/%');

grant select (image_url) on public.catalog_apps to anon, authenticated;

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
  c.image_url
from public.alerts a
join public.alert_types t on t.type = a.type
cross join public.alert_settings s
left join public.catalog_apps c on c.id = a.catalog_app_id
where a.active
  and not a.hidden
  and a.expires_at > now()
  and t.enabled;
