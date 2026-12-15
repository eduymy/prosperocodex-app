-- SPEC001 / T2 — Extensions, shared enums and helpers.
create extension if not exists vector with schema extensions;

do $$ begin
  create type public.content_status as enum ('active', 'deprecated', 'warning');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.source_kind as enum ('github', 'reddit', 'youtube', 'manual');
exception when duplicate_object then null; end $$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
