-- SPEC008 / T2 — Transcription schema: chunks.start_seconds, search_settings limits,
-- video_transcripts, ai_daily_usage and the triggers that keep transcripts in sync with their video.
-- Backward compatible: only adds columns, tables, grants, policies and triggers, and replaces
-- youtube_channels_cleanup (same behaviour plus the transcripts).

-- chunks.start_seconds (chunks already have a table-level select grant for anon and authenticated)
alter table public.chunks add column if not exists start_seconds int;
alter table public.chunks drop constraint if exists chunks_start_seconds_check;
alter table public.chunks add constraint chunks_start_seconds_check
  check (start_seconds is null or start_seconds >= 0);

-- search_settings -----------------------------------------------------------------------------------
alter table public.search_settings
  add column if not exists transcripts_enabled boolean not null default true,
  add column if not exists transcript_max_minutes_per_day int not null default 120
    constraint search_settings_transcript_minutes_check check (transcript_max_minutes_per_day > 0),
  add column if not exists transcript_max_embeddings_per_day int not null default 400
    constraint search_settings_transcript_embeddings_check check (transcript_max_embeddings_per_day >= 0),
  add column if not exists transcript_max_video_minutes int not null default 90
    constraint search_settings_transcript_video_minutes_check check (transcript_max_video_minutes > 0),
  add column if not exists transcript_max_attempts int not null default 3
    constraint search_settings_transcript_attempts_check check (transcript_max_attempts >= 1);

grant update (transcripts_enabled, transcript_max_minutes_per_day, transcript_max_embeddings_per_day,
              transcript_max_video_minutes, transcript_max_attempts)
  on public.search_settings to authenticated;

-- video_transcripts: written by the workers (connection role, bypasses RLS), read by the admin ----
create table if not exists public.video_transcripts (
  video_id         text primary key,
  document_id      uuid references public.documents (id) on delete cascade,
  status           text not null default 'pending'
                   check (status in ('pending', 'done', 'skipped', 'failed')),
  reason           text,
  duration_seconds int check (duration_seconds is null or duration_seconds >= 0),
  model            text,
  language         text,
  segments         int check (segments is null or segments >= 0),
  attempts         int not null default 0 check (attempts >= 0),
  source_hash      text,
  transcribed_at   timestamptz,
  updated_at       timestamptz not null default now()
);

create index if not exists video_transcripts_document_idx on public.video_transcripts (document_id);

alter table public.video_transcripts enable row level security;
revoke all on public.video_transcripts from anon, authenticated;
grant select on public.video_transcripts to authenticated;
drop policy if exists video_transcripts_admin_read on public.video_transcripts;
create policy video_transcripts_admin_read on public.video_transcripts for select to authenticated
  using (public.is_admin());

-- ai_daily_usage: daily spend (Pacific day) of video minutes and transcript embeddings ----------
create table if not exists public.ai_daily_usage (
  day    date not null,
  kind   text not null check (btrim(kind) <> ''),
  amount int not null default 0 check (amount >= 0),
  primary key (day, kind)
);

alter table public.ai_daily_usage enable row level security;
revoke all on public.ai_daily_usage from anon, authenticated;
grant select on public.ai_daily_usage to authenticated;
drop policy if exists ai_daily_usage_admin_read on public.ai_daily_usage;
create policy ai_daily_usage_admin_read on public.ai_daily_usage for select to authenticated
  using (public.is_admin());

-- Trigger 1: the transcript inherits status and firmware from its video ---------------------------
-- After update on the video; the update on the transcript document then fires
-- documents_propagate_to_chunks, which resets the chunks (they inherit from the document).
create or replace function public.documents_youtube_inherit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- The firmware is copied only when the video's own range changes: a status-only change must
  -- not wipe a range the LLM estimated for the transcript (SPEC008 / T8).
  fw_changed boolean := (new.firmware_min, new.firmware_max, new.firmware_source)
                        is distinct from (old.firmware_min, old.firmware_max, old.firmware_source);
begin
  update public.documents t
     set status          = new.status,
         firmware_min    = case when fw_changed then new.firmware_min else t.firmware_min end,
         firmware_max    = case when fw_changed then new.firmware_max else t.firmware_max end,
         firmware_source = case when fw_changed then new.firmware_source else t.firmware_source end
   where t.source_kind = 'youtube_transcript'
     and t.external_id = new.external_id
     and (t.status is distinct from new.status
          or (fw_changed and (t.firmware_min, t.firmware_max, t.firmware_source)
                             is distinct from (new.firmware_min, new.firmware_max, new.firmware_source)));
  return null;
end;
$$;

drop trigger if exists documents_youtube_inherit on public.documents;
create trigger documents_youtube_inherit
  after update on public.documents
  for each row
  when (new.source_kind = 'youtube'
        and (new.status is distinct from old.status
             or new.firmware_min is distinct from old.firmware_min
             or new.firmware_max is distinct from old.firmware_max
             or new.firmware_source is distinct from old.firmware_source))
  execute function public.documents_youtube_inherit();

-- Trigger 2: deleting a channel also deletes its transcripts -------------------------------------
create or replace function public.youtube_channels_cleanup()
returns trigger
language plpgsql
security definer -- the admin has no direct delete on the derived tables
set search_path = ''
as $$
begin
  delete from public.documents
   where source_kind in ('youtube', 'youtube_transcript') and raw ->> 'channelId' = old.channel_id;
  return old;
end;
$$;

-- Trigger 3: disabling a channel deletes its transcripts (D9) -------------------------------------
create or replace function public.youtube_channels_disable_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.documents
   where source_kind = 'youtube_transcript' and raw ->> 'channelId' = old.channel_id;
  return new;
end;
$$;

drop trigger if exists youtube_channels_disable_cleanup on public.youtube_channels;
create trigger youtube_channels_disable_cleanup
  after update of enabled on public.youtube_channels
  for each row
  when (old.enabled and not new.enabled)
  execute function public.youtube_channels_disable_cleanup();

revoke execute on function public.documents_youtube_inherit() from public, anon, authenticated;
revoke execute on function public.youtube_channels_cleanup() from public, anon, authenticated;
revoke execute on function public.youtube_channels_disable_cleanup() from public, anon, authenticated;
