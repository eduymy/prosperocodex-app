-- SPEC024 / T2 — Ingest launcher: pg_cron asks GitHub (pg_net) to run the ingest workflows.
--
-- The GitHub token is the Vault secret `github_dispatch_token`, created by hand in production.
-- This migration never creates it; without it nothing is sent (local database and CI).
--
-- Everything lives in the private schema `ingest_launcher` (not exposed by the API). The only
-- function reachable from the API is public.admin_ingest_launch_status().
--
-- Note on pg_net: Supabase grants PUBLIC access to net.http_request_queue (which holds the
-- Authorization header while a request waits) and `postgres` cannot revoke it. It is not
-- reachable through the API because the `net` schema is not exposed: never expose it.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create schema if not exists ingest_launcher;
revoke all on schema ingest_launcher from public, anon, authenticated;

-- Launches ---------------------------------------------------------------------------------------
create table if not exists ingest_launcher.launches (
  id          bigint generated always as identity primary key,
  workflow    text not null check (workflow in ('ingest-alerts.yml', 'ingest-github.yml')),
  launched_at timestamptz not null default now(),
  request_id  bigint, -- pg_net request; null when nothing was queued
  result      text not null check (result in ('no_token', 'sent', 'accepted', 'rejected', 'failed')),
  http_status int,
  message     text not null -- our own short text, never the response body
);
create index if not exists launches_workflow_idx
  on ingest_launcher.launches (workflow, launched_at desc);
alter table ingest_launcher.launches enable row level security; -- no policies: owner only
revoke all on ingest_launcher.launches from public, anon, authenticated;

-- Current outcome of every launch. pg_net is asynchronous and keeps the response only for some
-- hours, in an unlogged table whose request ids restart after a crash: hence the time window.
create or replace view ingest_launcher.launch_state
with (security_invoker = true)
as
select l.id,
       l.workflow,
       l.launched_at,
       case
         when l.result <> 'sent' then l.result
         when r.status_code between 200 and 299 then 'accepted'
         when r.status_code = 429 or r.status_code >= 500 then 'failed'
         when r.status_code is not null then 'rejected'
         when r.found then 'failed'
         when l.launched_at < now() - interval '10 minutes' then 'failed'
         else 'sent'
       end as result,
       case when l.result = 'sent' then r.status_code else l.http_status end as http_status,
       case
         when l.result <> 'sent' then l.message
         when r.status_code between 200 and 299 then 'GitHub ha aceptado la ejecución.'
         when r.status_code = 401 then 'GitHub rechaza el token: no es válido o ha caducado.'
         when r.status_code = 403 then
           'GitHub deniega la petición: falta el permiso de Actions o se ha superado el límite de peticiones.'
         when r.status_code = 404 then
           'GitHub no encuentra el workflow o el token no tiene acceso al repositorio.'
         when r.status_code = 422 then 'GitHub no acepta los datos de la petición.'
         when r.status_code = 429 then 'GitHub limita las peticiones.'
         when r.status_code >= 500 then 'GitHub ha devuelto un error interno.'
         when r.status_code is not null then 'GitHub ha rechazado la petición.'
         when r.timed_out then 'GitHub no ha respondido a tiempo.'
         when r.found then 'La petición no ha llegado a GitHub (error de red).'
         when l.launched_at < now() - interval '10 minutes' then
           'No se ha registrado ninguna respuesta.'
         else l.message
       end as message
  from ingest_launcher.launches l
  left join lateral (
    select true as found, h.status_code, h.timed_out
      from net._http_response h
     where l.result = 'sent'
       and h.id = l.request_id
       and h.created between l.launched_at - interval '1 minute'
                         and l.launched_at + interval '10 minutes'
     order by h.created desc
     limit 1
  ) r on true;
revoke all on ingest_launcher.launch_state from public, anon, authenticated;

-- Launcher (RF1) ----------------------------------------------------------------------------------
-- security invoker: only postgres (pg_cron) can reach it.
create or replace function ingest_launcher.launch(workflow text, inputs jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  token      text;
  request    bigint;
  launch_id  bigint;
  payload    jsonb := jsonb_build_object('ref', 'main');
begin
  if workflow is null or workflow not in ('ingest-alerts.yml', 'ingest-github.yml') then
    raise exception 'workflow not allowed: %', workflow using errcode = '22023';
  end if;

  -- Settle earlier launches while their responses still exist.
  update ingest_launcher.launches l
     set result = s.result, http_status = s.http_status, message = s.message
    from ingest_launcher.launch_state s
   where s.id = l.id and l.result = 'sent' and s.result <> 'sent';

  -- Retention: 30 days, for the launches and for the history of our two cron jobs.
  delete from ingest_launcher.launches l where l.launched_at < now() - interval '30 days';
  delete from cron.job_run_details d
   using cron.job j
   where j.jobid = d.jobid
     and j.jobname in ('ingest-launcher-alerts', 'ingest-launcher-github')
     and coalesce(d.end_time, d.start_time) < now() - interval '30 days';

  select btrim(s.decrypted_secret, E' \t\r\n') into token
    from vault.decrypted_secrets s
   where s.name = 'github_dispatch_token';

  if token is null or token = '' then
    insert into ingest_launcher.launches (workflow, result, message)
    values (launch.workflow, 'no_token', 'No hay token de GitHub guardado: no se ha enviado nada.')
    returning id into launch_id;
    return launch_id;
  end if;

  if inputs is not null and inputs <> '{}'::jsonb then
    payload := payload || jsonb_build_object('inputs', inputs);
  end if;

  begin
    request := net.http_post(
      url := 'https://api.github.com/repos/eduymy/prosperocodex-app/actions/workflows/'
             || workflow || '/dispatches',
      body := payload,
      headers := jsonb_build_object(
        'Accept', 'application/vnd.github+json',
        'Authorization', 'Bearer ' || token,
        'Content-Type', 'application/json',
        'User-Agent', 'prosperocodex-launcher',
        'X-GitHub-Api-Version', '2022-11-28'),
      timeout_milliseconds := 10000);
  exception when others then
    -- sqlerrm is not stored: it could carry the request headers.
    insert into ingest_launcher.launches (workflow, result, message)
    values (launch.workflow, 'failed', 'No se ha podido preparar la petición.')
    returning id into launch_id;
    return launch_id;
  end;

  insert into ingest_launcher.launches (workflow, request_id, result, message)
  values (launch.workflow, request, 'sent', 'Petición enviada, pendiente de respuesta.')
  returning id into launch_id;
  return launch_id;
end;
$$;

create or replace function ingest_launcher.launch_alerts()
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select ingest_launcher.launch('ingest-alerts.yml');
$$;

-- Discovery only in the 00:00 UTC run (D2).
create or replace function ingest_launcher.launch_github(at timestamptz default now())
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select ingest_launcher.launch(
    'ingest-github.yml',
    jsonb_build_object(
      'discover', case when extract(hour from at at time zone 'UTC') = 0 then 'true' else 'false' end));
$$;

-- Schedules (RF2) ---------------------------------------------------------------------------------
-- cron.schedule with a job name updates the job if it exists: safe to run again.
create or replace function ingest_launcher.schedule_jobs()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform cron.schedule('ingest-launcher-alerts', '17 * * * *',
                        'select ingest_launcher.launch_alerts()');
  perform cron.schedule('ingest-launcher-github', '0 0,6,12,18 * * *',
                        'select ingest_launcher.launch_github()');
end;
$$;

revoke execute on all functions in schema ingest_launcher from public, anon, authenticated;

select ingest_launcher.schedule_jobs();

-- Status for the admin panel (RF4) ----------------------------------------------------------------
-- Always one row per allowed workflow, with nulls when it has never been launched.
create or replace function public.admin_ingest_launch_status()
returns table (
  workflow         text,
  last_launched_at timestamptz,
  last_result      text,
  last_http_status int,
  last_message     text,
  last_accepted_at timestamptz,
  token_configured boolean,
  token_saved_at   timestamptz -- when the Vault secret was created; renewing it keeps the date
)
language plpgsql
stable
security definer -- the admin has no access to the private schema, Vault or net
set search_path = ''
as $$
#variable_conflict use_column
declare
  saved_at timestamptz; -- null without a usable token
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  select s.created_at into saved_at
    from vault.decrypted_secrets s
   where s.name = 'github_dispatch_token'
     and btrim(s.decrypted_secret, E' \t\r\n') <> '';

  return query
  select w.name,
         last.launched_at,
         last.result,
         last.http_status,
         last.message,
         (select max(a.launched_at)
            from ingest_launcher.launch_state a
           where a.workflow = w.name and a.result = 'accepted'),
         saved_at is not null,
         saved_at
    from unnest(array['ingest-alerts.yml', 'ingest-github.yml']) with ordinality as w(name, pos)
    left join lateral (
      select s.launched_at, s.result, s.http_status, s.message
        from ingest_launcher.launch_state s
       where s.workflow = w.name
       order by s.launched_at desc, s.id desc
       limit 1
    ) last on true
   order by w.pos;
end;
$$;

revoke execute on function public.admin_ingest_launch_status() from public, anon;
grant execute on function public.admin_ingest_launch_status() to authenticated;
