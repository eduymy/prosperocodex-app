-- SPEC001 / T3 — Source documents with mandatory freshness metadata (RF4).
create table if not exists public.documents (
  id               uuid primary key default gen_random_uuid(),
  source_kind      public.source_kind not null,
  external_id      text not null,
  source_url       text not null,
  title            text,
  author           text,
  content          text,
  content_hash     text not null,
  published_at     timestamptz not null,
  last_verified_at timestamptz not null,
  firmware_min     numeric(5,2),
  firmware_max     numeric(5,2),
  status           public.content_status not null default 'active',
  raw              jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint documents_source_unique unique (source_kind, external_id),
  constraint documents_firmware_range_check
    check (firmware_max is null or firmware_min is null or firmware_min <= firmware_max)
);

comment on column public.documents.firmware_max is 'NULL = "and later". firmware_min and firmware_max both NULL = not firmware specific.';

drop trigger if exists documents_set_updated_at on public.documents;
create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

create index if not exists documents_published_at_idx on public.documents (published_at desc);
