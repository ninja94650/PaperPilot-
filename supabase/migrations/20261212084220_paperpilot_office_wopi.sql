create table if not exists public.office_launch_codes (
 id uuid primary key default gen_random_uuid(), code_hash text not null unique, code_challenge text not null,
 owner_id uuid not null references auth.users(id) on delete cascade,
 document_id uuid not null references public.documents(id) on delete cascade,
 revision_id uuid not null references public.studio_document_revisions(id) on delete cascade,
 studio text not null check(studio in ('word','presentation')), studio_origin text not null, expires_at timestamptz not null,
 consumed_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists office_launch_codes_expiry_idx on public.office_launch_codes(expires_at);
create table if not exists public.office_sessions (
 id uuid primary key default gen_random_uuid(), token_hash text not null unique,
 owner_id uuid not null references auth.users(id) on delete cascade,
 document_id uuid not null references public.documents(id) on delete cascade,
 revision_id uuid not null references public.studio_document_revisions(id) on delete cascade,
 pending_revision_id uuid references public.studio_document_revisions(id) on delete set null,
 studio text not null check(studio in ('word','presentation')), expires_at timestamptz not null,
 revoked_at timestamptz, lock_id text, lock_expires_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists office_sessions_owner_document_idx on public.office_sessions(owner_id,document_id);
create index if not exists office_sessions_expiry_idx on public.office_sessions(expires_at) where revoked_at is null;
alter table public.office_launch_codes enable row level security;
alter table public.office_sessions enable row level security;
revoke all on public.office_launch_codes,public.office_sessions from public,anon,authenticated;
grant select,insert,update,delete on public.office_launch_codes,public.office_sessions to service_role;
create or replace function public.office_wopi_lock(p_session_id uuid,p_operation text,p_lock_id text)
returns table(status_code integer,current_lock text)
language plpgsql security invoker set search_path=public as $$
declare s public.office_sessions%rowtype; t timestamptz:=now();
begin
 if current_user<>'service_role' then raise exception 'office_wopi_service_role_only' using errcode='42501'; end if;
 if p_operation not in ('LOCK','REFRESH_LOCK','UNLOCK','GET_LOCK') then raise exception 'invalid_wopi_lock_operation' using errcode='22023'; end if;
 select * into s from public.office_sessions where id=p_session_id and revoked_at is null and expires_at>t for update;
 if not found then return query select 401,null::text; return; end if;
 if p_operation='GET_LOCK' then
  if s.lock_expires_at is null or s.lock_expires_at<=t then return query select 200,null::text; else return query select 200,s.lock_id; end if; return;
 end if;
 if p_operation='LOCK' then
  if s.lock_expires_at is null or s.lock_expires_at<=t or s.lock_id=p_lock_id then
   update public.office_sessions set lock_id=p_lock_id,lock_expires_at=t+interval '60 seconds',updated_at=t where id=p_session_id;
   return query select 200,p_lock_id;
  else return query select 409,s.lock_id; end if; return;
 end if;
 if s.lock_id is distinct from p_lock_id or s.lock_expires_at is null or s.lock_expires_at<=t then return query select 409,s.lock_id; return; end if;
 if p_operation='REFRESH_LOCK' then update public.office_sessions set lock_expires_at=t+interval '60 seconds',updated_at=t where id=p_session_id; return query select 200,p_lock_id; return; end if;
 update public.office_sessions set lock_id=null,lock_expires_at=null,updated_at=t where id=p_session_id;
 return query select 200,null::text;
end; $$;
revoke all on function public.office_wopi_lock(uuid,text,text) from public,anon,authenticated;
grant execute on function public.office_wopi_lock(uuid,text,text) to service_role;

-- Extend the existing audit action allowlist for the Office save lifecycle.
alter table public.studio_audit_events drop constraint if exists studio_audit_events_action_check;
alter table public.studio_audit_events add constraint studio_audit_events_action_check
  check (action = any (array[
    'launch_code_issued','studio_session_created','studio_session_closed',
    'all_studio_sessions_revoked','revision_quarantined','revision_promoted',
    'revision_rejected','document_deleted','office_revision_quarantined'
  ]));
