-- SPEC008 / T1–T3 — transcription schema, access, triggers and search_chunks.start_seconds
-- (CA4 SQL, CA7, CA9 SQL, CA13 SQL).
begin;
select plan(33);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

update public.search_settings set transcripts_enabled = true;

-- Defaults and CHECKs ------------------------------------------------------------------------------
select has_column('public', 'chunks', 'start_seconds', 'chunks.start_seconds exists');
select ok('youtube_transcript' = any (enum_range(null::public.source_kind)::text[]),
  'source_kind has youtube_transcript');
select is(
  (select row(transcripts_enabled, transcript_max_minutes_per_day, transcript_max_embeddings_per_day,
              transcript_max_video_minutes, transcript_max_attempts)::text
     from public.search_settings),
  '(t,120,400,90,3)', 'defaults of the new settings');
select throws_ok($$update public.search_settings set transcript_max_minutes_per_day = 0$$, '23514', null,
  'minutes per day must be positive');
select throws_ok($$update public.search_settings set transcript_max_embeddings_per_day = -1$$, '23514', null,
  'embeddings per day cannot be negative');
select lives_ok($$update public.search_settings set transcript_max_embeddings_per_day = 0$$,
  'embeddings per day may be zero');
select throws_ok($$update public.search_settings set transcript_max_video_minutes = 0$$, '23514', null,
  'max video minutes must be positive');
select throws_ok($$update public.search_settings set transcript_max_attempts = 0$$, '23514', null,
  'attempts must be at least 1');
select throws_ok($$insert into public.video_transcripts (video_id, status) values ('v-bad', 'nope')$$,
  '23514', null, 'video_transcripts.status is checked');
select throws_ok($$insert into public.ai_daily_usage (day, kind, amount) values (current_date, 'k', -1)$$,
  '23514', null, 'ai_daily_usage.amount cannot be negative');

-- Fixture: a channel, a video and its transcript ----------------------------------------------------
insert into public.youtube_channels (channel_id, handle, name, uploads_playlist_id, review_note)
values ('UC-tr-test', '@trtest', 'Tr test', 'UU-tr-test', 'test'),
       ('UC-other', '@trother', 'Tr other', 'UU-other', 'test');
insert into public.documents
  (id, source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, status, raw)
values
  ('91000000-0000-0000-0000-000000000001', 'youtube', 'trvid1', 'https://www.youtube.com/watch?v=trvid1',
   'Video one', 'h', now() - interval '5 days', now(), null, null, 'active', '{"channelId":"UC-tr-test"}'),
  ('91000000-0000-0000-0000-000000000002', 'youtube_transcript', 'trvid1',
   'https://www.youtube.com/watch?v=trvid1', 'Video one', 'h', now() - interval '5 days', now(),
   null, null, 'active', '{"channelId":"UC-tr-test"}'),
  ('91000000-0000-0000-0000-000000000003', 'youtube', 'trvid2', 'https://www.youtube.com/watch?v=trvid2',
   'Video two', 'h', now() - interval '5 days', now(), null, null, 'active', '{"channelId":"UC-other"}'),
  ('91000000-0000-0000-0000-000000000004', 'youtube_transcript', 'trvid2',
   'https://www.youtube.com/watch?v=trvid2', 'Video two', 'h', now() - interval '5 days', now(),
   null, null, 'active', '{"channelId":"UC-other"}');
insert into public.chunks (document_id, ordinal, content, start_seconds) values
  ('91000000-0000-0000-0000-000000000002', 0, 'zqtrans spoken words here', 754),
  ('91000000-0000-0000-0000-000000000004', 0, 'zqtrans other channel words', 30);
insert into public.video_transcripts (video_id, document_id, status)
values ('trvid1', '91000000-0000-0000-0000-000000000002', 'done');
insert into public.ai_daily_usage (day, kind, amount) values (current_date, 'tr-test-minutes', 5);

select throws_ok($$update public.chunks set start_seconds = -1
  where document_id = '91000000-0000-0000-0000-000000000002'$$, '23514', null,
  'start_seconds cannot be negative');

-- Access: anon sees nothing, admin reads, nobody writes --------------------------------------------
set local role anon;
select throws_ok($$select * from public.video_transcripts$$, '42501', null, 'anon cannot read video_transcripts');
select throws_ok($$select * from public.ai_daily_usage$$, '42501', null, 'anon cannot read ai_daily_usage');
reset role;

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from public.video_transcripts), 0, 'a non-admin sees no video_transcripts');
select is((select count(*)::int from public.ai_daily_usage), 0, 'a non-admin sees no ai_daily_usage');
reset role;

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from public.video_transcripts where video_id = 'trvid1'), 1,
  'the admin reads video_transcripts');
select is((select count(*)::int from public.ai_daily_usage where kind = 'tr-test-minutes'), 1,
  'the admin reads ai_daily_usage');
select throws_ok($$insert into public.video_transcripts (video_id) values ('v-adm')$$, '42501', null,
  'the admin cannot write video_transcripts');
select throws_ok($$update public.ai_daily_usage set amount = 1$$, '42501', null,
  'the admin cannot write ai_daily_usage');
-- Audit of the new settings
update public.search_settings set transcript_max_minutes_per_day = 99;
reset role;
select is(
  (select count(*)::int from public.admin_audit
    where table_name = 'search_settings' and after ->> 'transcript_max_minutes_per_day' = '99'
      and before ->> 'transcript_max_minutes_per_day' = '120'
      and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'editing the transcript limits is audited');
set local request.jwt.claims = '';

-- Inheritance from the video (CA4) ------------------------------------------------------------------
update public.documents set firmware_min = 4.00, firmware_max = 10.01, firmware_source = 'heuristic'
 where id = '91000000-0000-0000-0000-000000000001';
select is(
  (select row(firmware_min, firmware_max, firmware_source)::text from public.documents
    where id = '91000000-0000-0000-0000-000000000002'),
  '(4.00,10.01,heuristic)', 'the transcript inherits the firmware range and source');
select is(
  (select row(firmware_min, firmware_max)::text from public.chunks
    where document_id = '91000000-0000-0000-0000-000000000002'),
  '(4.00,10.01)', 'and its chunks follow the transcript');
update public.documents set status = 'deprecated' where id = '91000000-0000-0000-0000-000000000001';
select is((select status::text from public.documents where id = '91000000-0000-0000-0000-000000000002'),
  'deprecated', 'a deprecated video deprecates its transcript');
select is((select status::text from public.chunks where document_id = '91000000-0000-0000-0000-000000000002'),
  'deprecated', 'and its chunks');
update public.documents set status = 'active' where id = '91000000-0000-0000-0000-000000000001';
select is((select status::text from public.documents where id = '91000000-0000-0000-0000-000000000002'),
  'active', 'the status comes back with the video');
-- A status-only change of a video without a range keeps the LLM range of its transcript (T8).
update public.documents set firmware_min = 5.00, firmware_max = 9.00, firmware_source = 'llm'
 where id = '91000000-0000-0000-0000-000000000004';
update public.documents set status = 'warning' where id = '91000000-0000-0000-0000-000000000003';
select is(
  (select row(status, firmware_min, firmware_max, firmware_source)::text from public.documents
    where id = '91000000-0000-0000-0000-000000000004'),
  '(warning,5.00,9.00,llm)', 'a status-only change keeps the transcript''s own range');
update public.documents set status = 'active' where id = '91000000-0000-0000-0000-000000000003';

-- search_chunks: start_seconds and the switch (CA7, CA13) -------------------------------------------
select is((select start_seconds from public.search_chunks('zqtrans spoken', null, null, 10)
            where document_id = '91000000-0000-0000-0000-000000000002'),
  754, 'search_chunks returns start_seconds');
update public.search_settings set transcripts_enabled = false;
select is((select count(*)::int from public.search_chunks('zqtrans', null, null, 10)), 0,
  'with transcripts_enabled = false, transcript chunks are excluded');
update public.search_settings set transcripts_enabled = true;

-- Channel cleanup (CA13) ------------------------------------------------------------------------------
update public.youtube_channels set enabled = false where channel_id = 'UC-tr-test';
select is((select count(*)::int from public.documents where source_kind = 'youtube_transcript'
            and external_id = 'trvid1'), 0, 'disabling a channel deletes its transcripts');
select is((select count(*)::int from public.documents where source_kind = 'youtube'
            and external_id = 'trvid1'), 1, 'but keeps its videos');
select is((select count(*)::int from public.video_transcripts where video_id = 'trvid1'), 0,
  'and the video_transcripts row cascades');
select is((select count(*)::int from public.documents where source_kind = 'youtube_transcript'
            and external_id = 'trvid2'), 1, 'other channels keep their transcripts');
delete from public.youtube_channels where channel_id = 'UC-other';
select is((select count(*)::int from public.documents where external_id = 'trvid2'), 0,
  'deleting a channel deletes its videos and transcripts');

select * from finish();
rollback;
