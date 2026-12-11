-- PaperPilot shared studio sessions and immutable document revisions.
-- Existing objects are deliberately marked legacy_unverified: they are not
-- eligible for studio launch until a trusted scanner has approved a revision.

create table if not exists public.studio_studio_document_revisions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision_number integer not null check (revision_number > 0),
  parent_revision_id uuid references public.studio_studio_document_revisions(id) on delete set null,
  storage_bucket text not null default 'documents'
    check (storage_bucket in ('documents', 'documents-quarantine')),
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
  sha256 text,
  status text not null default 'legacy_unverified'
    check (status in ('legacy_unverified','quarantined','clean','rejected','failed')),
  created_at timestamptz not null default now(),
  scanned_at timestamptz,
  scan_started_at timestamptz,
  scan_attempts integer not null default 0 check (scan_attempts >= 0),
  scan_last_error text,
  unique (document_id, revision_number),
  unique (storage_bucket, storage_path)
);

alter table public.documents
  add column if not exists current_revision_id uuid;

insert into public.studio_studio_document_revisions (
  document_id, owner_id, revision_number, storage_bucket, storage_path,
  mime_type, size_bytes, status, created_at
)
select d.id, d.owner_id, 1, 'documents', d.storage_path,
       d.mime_type, greatest(d.size_bytes, 1), 'legacy_unverified', d.created_at
from public.documents d
where not exists (
  select 1 from public.studio_studio_document_revisions r where r.document_id = d.id
);

update public.documents d
set current_revision_id = (
  select r.id from public.studio_studio_document_revisions r
  where r.document_id = d.id
  order by r.revision_number desc limit 1
)
where d.current_revision_id is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'documents_current_revision_fk'
  ) then
    alter table public.documents
      add constraint documents_current_revision_fk
      foreign key (current_revision_id)
      references public.studio_studio_document_revisions(id)
      on delete set null;
  end if;
end $$;


-- Only the server may change the pointer or metadata that determines which
-- bytes are considered the current document revision.
create or replace function public.guard_document_revision_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user <> 'service_role' then
    if new.current_revision_id is distinct from old.current_revision_id
       or new.storage_path is distinct from old.storage_path
       or new.status is distinct from old.status
       or new.size_bytes is distinct from old.size_bytes
       or new.mime_type is distinct from old.mime_type then
      raise exception 'document_revision_fields_are_server_managed'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists documents_revision_fields_guard on public.documents;
create trigger documents_revision_fields_guard
before update on public.documents
for each row execute function public.guard_document_revision_fields();

revoke all on function public.guard_document_revision_fields() from public, anon, authenticated;
grant execute on function public.guard_document_revision_fields() to service_role;

-- Browser clients may read their own clean objects but cannot write directly
-- into the clean bucket or bypass the quarantine -> scanner -> promotion path.
drop policy if exists documents_storage_insert_own on storage.objects;
drop policy if exists documents_storage_update_own on storage.objects;
drop policy if exists documents_storage_delete_own on storage.objects;

create index if not exists studio_document_revisions_owner_document_idx
  on public.studio_studio_document_revisions(owner_id, document_id, revision_number desc);
create index if not exists studio_document_revisions_scan_queue_idx
  on public.studio_studio_document_revisions(status, created_at)
  where status = 'quarantined';

-- Atomically lease one quarantine object to a scanner worker. The lease is
-- recoverable after ten minutes if a worker crashes; no public role can claim.
create or replace function public.claim_document_revision_for_scan()
returns table (
  id uuid,
  owner_id uuid,
  document_id uuid,
  storage_bucket text,
  storage_path text,
  mime_type text,
  size_bytes bigint,
  sha256 text,
  scan_attempts integer
)
language plpgsql
security invoker
set search_path = public
as $
begin
  if current_user <> 'service_role' then
    raise exception 'scanner_worker_only' using errcode = '42501';
  end if;

  update public.studio_studio_document_revisions r
  set status = 'failed',
      scanned_at = now(),
      scan_last_error = coalesce(r.scan_last_error, 'Scanner retry limit reached.')
  where r.status = 'quarantined'
    and r.scan_attempts >= 5
    and r.scan_started_at < now() - interval '10 minutes';

  update public.documents d
  set status = 'failed'
  where d.current_revision_id is null
    and d.status = 'processing'
    and exists (
      select 1 from public.studio_studio_document_revisions r
      where r.document_id = d.id and r.status = 'failed'
    );

  return query
  with candidate as (
    select r.id
    from public.studio_studio_document_revisions r
    where r.status = 'quarantined'
      and r.scan_attempts < 5
      and (r.scan_started_at is null or r.scan_started_at < now() - interval '10 minutes')
    order by r.created_at
    for update skip locked
    limit 1
  ), claimed as (
    update public.studio_studio_document_revisions r
    set scan_started_at = now(),
        scan_attempts = r.scan_attempts + 1
    from candidate c
    where r.id = c.id
    returning r.*
  )
  select c.id, c.owner_id, c.document_id, c.storage_bucket,
         c.storage_path, c.mime_type, c.size_bytes, c.sha256, c.scan_attempts
  from claimed c;
end;
$;

revoke all on function public.claim_document_revision_for_scan() from public, anon, authenticated;
grant execute on function public.claim_document_revision_for_scan() to service_role;

create table if not exists public.studio_launch_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (length(code_hash) = 64),
  code_challenge text not null check (length(code_challenge) = 43),
  owner_id uuid not null references auth.users(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  revision_id uuid not null references public.studio_studio_document_revisions(id) on delete cascade,
  studio text not null check (studio in ('pdf','picture','word','presentation')),
  studio_origin text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  check (expires_at > created_at)
);
create index if not exists studio_launch_codes_expiry_idx
  on public.studio_launch_codes(expires_at)
  where consumed_at is null;

create table if not exists public.studio_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (length(token_hash) = 64),
  owner_id uuid not null references auth.users(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  revision_id uuid not null references public.studio_studio_document_revisions(id) on delete cascade,
  studio text not null check (studio in ('pdf','picture','word','presentation')),
  studio_origin text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  check (expires_at > created_at)
);
create index if not exists studio_sessions_owner_active_idx
  on public.studio_sessions(owner_id, expires_at)
  where revoked_at is null;
create index if not exists studio_sessions_document_active_idx
  on public.studio_sessions(document_id, expires_at)
  where revoked_at is null;

create table if not exists public.studio_audit_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  document_id uuid references public.documents(id) on delete set null,
  studio text check (studio is null or studio in ('pdf','picture','word','presentation')),
  action text not null check (action in (
    'launch_code_issued','studio_session_created','studio_session_closed',
    'all_studio_sessions_revoked','revision_quarantined',
    'revision_promoted','revision_rejected','document_deleted'
  )),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists studio_audit_events_owner_created_idx
  on public.studio_audit_events(owner_id, created_at desc);

-- Quarantine is private and has no client-facing Storage policies. Only the
-- server-side secret client can write/read it while a scanner reviews a file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents-quarantine',
  'documents-quarantine',
  false,
  20971520,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

alter table public.studio_studio_document_revisions enable row level security;
alter table public.studio_launch_codes enable row level security;
alter table public.studio_sessions enable row level security;
alter table public.studio_audit_events enable row level security;

-- These tables are intentionally server-only. Do not add authenticated or anon
-- policies; all access passes through owner-checked server routes.
revoke all on public.studio_studio_document_revisions from anon, authenticated;
revoke all on public.studio_launch_codes from anon, authenticated;
revoke all on public.studio_sessions from anon, authenticated;
revoke all on public.studio_audit_events from anon, authenticated;
grant all on public.studio_studio_document_revisions to service_role;
grant all on public.studio_launch_codes to service_role;
grant all on public.studio_sessions to service_role;
grant all on public.studio_audit_events to service_role;

-- Called only by the server-side scanner completion route using service_role.
-- SECURITY INVOKER is deliberate: do not turn this into a public definer function.
create or replace function public.promote_document_revision(
  p_revision_id uuid,
  p_expected_parent_revision_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_revision public.studio_document_revisions%rowtype;
  v_current_revision_id uuid;
begin
  select * into v_revision
  from public.studio_document_revisions
  where id = p_revision_id
  for update;

  if not found or v_revision.status <> 'quarantined'
     or v_revision.storage_bucket <> 'documents-quarantine' then
    raise exception 'revision_not_quarantined' using errcode = 'P0001';
  end if;

  select current_revision_id into v_current_revision_id
  from public.documents
  where id = v_revision.document_id and owner_id = v_revision.owner_id
  for update;

  if not found or v_current_revision_id is distinct from p_expected_parent_revision_id
     or v_revision.parent_revision_id is distinct from p_expected_parent_revision_id then
    raise exception 'revision_conflict' using errcode = '40001';
  end if;

  update public.studio_document_revisions
  set status = 'clean',
      storage_bucket = 'documents',
      storage_path = p_storage_path,
      scanned_at = now()
  where id = p_revision_id;

  update public.documents
  set current_revision_id = p_revision_id,
      storage_path = p_storage_path,
      mime_type = v_revision.mime_type,
      size_bytes = v_revision.size_bytes,
      status = 'ready',
      updated_at = now()
  where id = v_revision.document_id
    and owner_id = v_revision.owner_id;

  return true;
end;
$$;

revoke all on function public.promote_document_revision(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.promote_document_revision(uuid, uuid, text) to service_role;
