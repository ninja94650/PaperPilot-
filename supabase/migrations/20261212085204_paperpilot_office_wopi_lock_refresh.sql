create or replace function public.office_wopi_lock(
  p_session_id uuid,
  p_operation text,
  p_lock_id text,
  p_old_lock text
)
returns table(status_code integer,current_lock text)
language plpgsql
security invoker
set search_path=public
as $$
declare
  s public.office_sessions%rowtype;
  t timestamptz := now();
begin
  if current_user <> 'service_role' then
    raise exception 'office_wopi_service_role_only' using errcode='42501';
  end if;
  if p_operation not in ('LOCK','REFRESH_LOCK','UNLOCK','GET_LOCK','UNLOCK_AND_RELOCK') then
    raise exception 'invalid_wopi_lock_operation' using errcode='22023';
  end if;
  if p_operation <> 'GET_LOCK' and (p_lock_id is null or length(p_lock_id) > 1024) then
    raise exception 'invalid_wopi_lock_id' using errcode='22023';
  end if;

  select * into s
  from public.office_sessions
  where id=p_session_id and revoked_at is null and expires_at>t
  for update;
  if not found then
    return query select 401,null::text;
    return;
  end if;

  if p_operation='GET_LOCK' then
    if s.lock_expires_at is null or s.lock_expires_at<=t then
      return query select 200,null::text;
    else
      return query select 200,s.lock_id;
    end if;
    return;
  end if;

  if p_operation='LOCK' then
    if s.lock_expires_at is null or s.lock_expires_at<=t then
      update public.office_sessions set lock_id=p_lock_id,lock_expires_at=t+interval '30 minutes',updated_at=t where id=p_session_id;
      return query select 200,p_lock_id;
    elsif s.lock_id=p_lock_id then
      update public.office_sessions set lock_expires_at=t+interval '30 minutes',updated_at=t where id=p_session_id;
      return query select 200,p_lock_id;
    elsif p_old_lock is not null and s.lock_id=p_old_lock then
      update public.office_sessions set lock_id=p_lock_id,lock_expires_at=t+interval '30 minutes',updated_at=t where id=p_session_id;
      return query select 200,p_lock_id;
    else
      return query select 409,s.lock_id;
    end if;
    return;
  end if;

  if p_operation='UNLOCK_AND_RELOCK' then
    if p_old_lock is not null and s.lock_id=p_old_lock and s.lock_expires_at>t then
      update public.office_sessions set lock_id=p_lock_id,lock_expires_at=t+interval '30 minutes',updated_at=t where id=p_session_id;
      return query select 200,p_lock_id;
    else
      return query select 409,s.lock_id;
    end if;
    return;
  end if;

  if s.lock_id is distinct from p_lock_id or s.lock_expires_at is null or s.lock_expires_at<=t then
    return query select 409,s.lock_id;
    return;
  end if;

  if p_operation='REFRESH_LOCK' then
    update public.office_sessions set lock_expires_at=t+interval '30 minutes',updated_at=t where id=p_session_id;
    return query select 200,p_lock_id;
    return;
  end if;

  update public.office_sessions set lock_id=null,lock_expires_at=null,updated_at=t where id=p_session_id;
  return query select 200,null::text;
end;
$$;

create or replace function public.office_wopi_lock(
  p_session_id uuid,
  p_operation text,
  p_lock_id text
)
returns table(status_code integer,current_lock text)
language sql
security invoker
set search_path=public
as $$
  select * from public.office_wopi_lock(p_session_id,p_operation,p_lock_id,null::text);
$$;

revoke all on function public.office_wopi_lock(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.office_wopi_lock(uuid,text,text,text) to service_role;
revoke all on function public.office_wopi_lock(uuid,text,text) from public,anon,authenticated;
grant execute on function public.office_wopi_lock(uuid,text,text) to service_role;
