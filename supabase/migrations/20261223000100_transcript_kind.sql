-- SPEC008 / T1 — New document kind for video transcriptions.
-- Alone in its migration: the new enum value cannot be used in the transaction that adds it.
alter type public.source_kind add value if not exists 'youtube_transcript';
