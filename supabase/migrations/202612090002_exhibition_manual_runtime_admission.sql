begin;

-- Owner Decision: exhibition open/close is manual Start/Pause/Stop only.
-- starts_at/ends_at remain on exhibition_runtime for provision compatibility and
-- operator display, but they no longer gate admission and no longer clip the
-- exhibition-wide budget ledger. Daily UTC caps stay as a separate safety limit.

create or replace function public.admit_guarded_exhibition_attempt(
  p_owner uuid,p_controller text,p_session uuid,p_experience uuid,p_generation uuid,p_space text,p_materials jsonb,p_model text,p_attempt uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  settings public.exhibition_runtime%rowtype;
  now_at timestamptz;
  day_start timestamptz;
  day_cost numeric;
  exhibition_cost numeric;
  admitted_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  now_at := clock_timestamp();
  select * into settings from public.exhibition_runtime where id and owner_id=p_owner;
  if not found or not public.exhibition_controller_authorized(p_owner,p_controller) then
    return jsonb_build_object('status','unauthorized');
  end if;
  if settings.mode<>'running' then return jsonb_build_object('status','paused'); end if;
  if settings.daily_limit_micros is null or settings.exhibition_limit_micros is null
     or settings.attempt_cost_micros is null then
    return jsonb_build_object('status','unavailable');
  end if;
  if p_model is distinct from 'qwen-image-2.1-turbo' or
     not public.exhibition_generation_is_current(p_owner,p_session,p_experience,p_generation,p_space,p_materials) then
    return jsonb_build_object('status','stale');
  end if;
  -- Dual occupancy gate (with reserve): keep the recovery-era admit check after
  -- collapsing the wrapper. Soft-released unknown/late rows do not block because
  -- exhibition_has_unresolved_dispatch honors exhibition_occupancy_released.
  if public.exhibition_has_unresolved_dispatch(p_owner)
     and not exists(select 1 from public.exhibition_api_attempts where generation_id=p_generation) then
    return jsonb_build_object('status','occupied');
  end if;
  if not exists(select 1 from public.generation_jobs where generation_id=p_generation and owner_id=p_owner
       and experience_id=p_experience and status='running' and abandoned_at is null and provider_started_at is null and exhibition_release is null)
     or exists(select 1 from public.exhibition_api_attempts where generation_id=p_generation) then
    return jsonb_build_object('status','duplicate');
  end if;

  day_start := date_trunc('day',now_at at time zone 'UTC') at time zone 'UTC';
  -- Exhibition total ($20) covers every billable attempt in the ledger for this
  -- installation. Do not re-window by starts_at/ends_at or clear on mode changes.
  select coalesce(sum(greatest(reserved_cost_micros,coalesce(confirmed_cost_micros,0))) filter (where dispatched_at>=day_start),0),
      coalesce(sum(greatest(reserved_cost_micros,coalesce(confirmed_cost_micros,0))),0)
    into day_cost,exhibition_cost from public.exhibition_api_attempts
    where status<>'not_dispatched';
  if day_cost+settings.attempt_cost_micros>settings.daily_limit_micros
    or exhibition_cost+settings.attempt_cost_micros>settings.exhibition_limit_micros then
    return jsonb_build_object('status','budget');
  end if;

  update public.generation_jobs set provider_started_at=now_at
    where generation_id=p_generation and abandoned_at is null and status='running'
      and provider_started_at is null and exhibition_release is null;
  if not found then return jsonb_build_object('status','stale'); end if;

  insert into public.exhibition_api_attempts(attempt_id,generation_id,experience_id,provider,model,status,dispatched_at,reserved_cost_micros)
    values(p_attempt,p_generation,p_experience,'qwen',p_model,'dispatched',now_at,settings.attempt_cost_micros)
    returning attempt_id into admitted_id;
  return jsonb_build_object('status','admitted','attemptId',admitted_id);
end;
$$;

revoke all on function public.admit_guarded_exhibition_attempt(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.admit_guarded_exhibition_attempt(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid)
  to service_role;

commit;
