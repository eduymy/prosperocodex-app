-- SPEC001 / T4 — Indexable chunks with denormalized freshness metadata (RF5).
create table if not exists public.chunks (
  id               uuid primary key default gen_random_uuid(),
  document_id      uuid not null references public.documents (id) on delete cascade,
  ordinal          int not null,
  content          text not null,
  token_count      int,
  embedding        extensions.vector(768),
  published_at     timestamptz not null,
  last_verified_at timestamptz not null,
  firmware_min     numeric(5,2),
  firmware_max     numeric(5,2),
  status           public.content_status not null,
  created_at       timestamptz not null default now(),
  constraint chunks_document_ordinal_unique unique (document_id, ordinal),
  constraint chunks_firmware_range_check
    check (firmware_max is null or firmware_min is null or firmware_min <= firmware_max)
);

create index if not exists chunks_document_id_idx on public.chunks (document_id);

-- Before insert/update: inherit missing freshness fields from the document and
-- ensure the chunk's firmware range lies within the document's range.
create or replace function public.chunks_sync_from_document()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  d public.documents%rowtype;
begin
  select * into d from public.documents where id = new.document_id;
  if not found then
    raise exception 'document % not found', new.document_id;
  end if;

  if tg_op = 'INSERT' then
    new.published_at     := coalesce(new.published_at, d.published_at);
    new.last_verified_at := coalesce(new.last_verified_at, d.last_verified_at);
    new.status           := coalesce(new.status, d.status);
    if new.firmware_min is null and new.firmware_max is null then
      new.firmware_min := d.firmware_min;
      new.firmware_max := d.firmware_max;
    end if;
  end if;

  -- A document with a NULL/NULL range is not firmware specific: chunks may narrow freely.
  if d.firmware_min is not null or d.firmware_max is not null then
    if (d.firmware_min is not null and (new.firmware_min is null or new.firmware_min < d.firmware_min))
       or (d.firmware_max is not null and (new.firmware_max is null or new.firmware_max > d.firmware_max)) then
      raise exception using
        errcode = 'check_violation',
        message = format('chunk firmware range [%s, %s] is outside document range [%s, %s]',
                         new.firmware_min, new.firmware_max, d.firmware_min, d.firmware_max);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists chunks_sync_from_document on public.chunks;
create trigger chunks_sync_from_document
  before insert or update on public.chunks
  for each row execute function public.chunks_sync_from_document();

-- After a document update: propagate freshness metadata to its chunks.
create or replace function public.documents_propagate_to_chunks()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  range_changed boolean := new.firmware_min is distinct from old.firmware_min
                           or new.firmware_max is distinct from old.firmware_max;
begin
  if range_changed
     or new.status is distinct from old.status
     or new.last_verified_at is distinct from old.last_verified_at
     or new.published_at is distinct from old.published_at then
    -- Single UPDATE so the chunk range check always sees a consistent row.
    -- If the document range changes, chunk ranges are reset to the document's.
    update public.chunks c
       set status           = new.status,
           last_verified_at = new.last_verified_at,
           published_at     = new.published_at,
           firmware_min     = case when range_changed then new.firmware_min else c.firmware_min end,
           firmware_max     = case when range_changed then new.firmware_max else c.firmware_max end
     where c.document_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists documents_propagate_to_chunks on public.documents;
create trigger documents_propagate_to_chunks
  after update on public.documents
  for each row execute function public.documents_propagate_to_chunks();
