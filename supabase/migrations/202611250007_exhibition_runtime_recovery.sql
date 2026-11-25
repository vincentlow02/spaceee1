begin;

-- A visitor closing their experience does not settle an upstream request.
-- Both checks use the same lock as the P1 reservation and dispatch functions.
create function public.exhibition_has_unresolved_dispatch(p_owner uuid)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from public.exhibition_api_attempts a
    join public.generation_jobs j on j.generation_id=a.generation_id
    where j.owner_id=p_owner and a.status in ('dispatched','unknown')
      and j.exhibition_release->>'reason' is distinct from 'provider_terminal_reviewed'
  );
$$;

create function public.reconcile_closed_exhibition_jobs(p_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  with eligible as (
    select j.generation_id,j.experience_id,
      case when a.status in ('completed','failed') then 'provider_terminal'
           else 'confirmed_not_dispatched' end as reason
    from public.generation_jobs j
    join public.exhibition_experiences e on e.experience_id=j.experience_id and e.owner_id=j.owner_id
    left join public.exhibition_api_attempts a on a.generation_id=j.generation_id and a.experience_id=e.experience_id
    where j.owner_id=p_owner and e.status<>'active' and j.exhibition_release is null
      and j.status in ('running','image_generated','needs_review')
      and (a.status in ('completed','failed','not_dispatched')
        or (a.attempt_id is null and j.provider_started_at is null))
  ), released as (
    update public.generation_jobs j
      set abandoned_at=coalesce(j.abandoned_at,clock_timestamp()),
          exhibition_release=jsonb_build_object('reason',eligible.reason,'released_at',clock_timestamp())
    from eligible where j.generation_id=eligible.generation_id and j.exhibition_release is null
    returning j.generation_id,j.experience_id,eligible.reason
  )
  insert into public.exhibition_dashboard_events(owner_id,experience_id,generation_id,category,event_type,payload)
    select p_owner,experience_id,generation_id,'system','generation_reservation_reconciled',jsonb_build_object('reason',reason)
    from released;
end $$;

alter function public.reserve_guarded_exhibition_generation(uuid,text,uuid,uuid,uuid,text,jsonb)
  rename to reserve_guarded_exhibition_generation_p1;
alter function public.admit_guarded_exhibition_attempt(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid)
  rename to admit_guarded_exhibition_attempt_p1;

create function public.reserve_guarded_exhibition_generation(
  p_owner uuid,p_controller text,p_session uuid,p_experience uuid,p_generation uuid,p_space text,p_materials jsonb
) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if public.exhibition_controller_authorized(p_owner,p_controller)
    and exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner and mode='running')
    and public.exhibition_generation_is_current(p_owner,p_session,p_experience,p_generation,p_space,p_materials)
    and not exists(select 1 from public.generation_jobs where generation_id=p_generation) then
    if public.exhibition_has_unresolved_dispatch(p_owner) then return 'occupied'; end if;
    perform public.reconcile_closed_exhibition_jobs(p_owner);
  end if;
  return public.reserve_guarded_exhibition_generation_p1(p_owner,p_controller,p_session,p_experience,p_generation,p_space,p_materials);
end $$;

create function public.admit_guarded_exhibition_attempt(
  p_owner uuid,p_controller text,p_session uuid,p_experience uuid,p_generation uuid,p_space text,p_materials jsonb,p_model text,p_attempt uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if public.exhibition_controller_authorized(p_owner,p_controller)
    and exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner and mode='running')
    and public.exhibition_generation_is_current(p_owner,p_session,p_experience,p_generation,p_space,p_materials)
    and public.exhibition_has_unresolved_dispatch(p_owner)
    and not exists(select 1 from public.exhibition_api_attempts where generation_id=p_generation) then
    return jsonb_build_object('status','occupied');
  end if;
  return public.admit_guarded_exhibition_attempt_p1(p_owner,p_controller,p_session,p_experience,p_generation,p_space,p_materials,p_model,p_attempt);
end $$;

-- Access is limited to an authenticated database operator with independently
-- verified terminal evidence. A controller or Dashboard session cannot attest.
create function public.review_guarded_exhibition_dispatch(
  p_owner uuid,p_generation uuid,p_attempt uuid,p_expected_updated_at timestamptz,p_evidence_reference text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  selected_experience uuid;
begin
  if p_evidence_reference is null or p_evidence_reference !~ '^[A-Za-z0-9_-]{8,128}$' then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner and mode in ('paused','stopped')) then return false; end if;
  select j.experience_id into selected_experience from public.generation_jobs j
    join public.exhibition_experiences e on e.experience_id=j.experience_id and e.owner_id=j.owner_id
    join public.exhibition_api_attempts a on a.attempt_id=p_attempt and a.generation_id=j.generation_id and a.experience_id=e.experience_id
    where j.owner_id=p_owner and j.generation_id=p_generation and j.updated_at=p_expected_updated_at
      and (j.exhibition_release is null or (j.exhibition_release->>'reason' is null and j.exhibition_release ? 'evidence'))
      and e.status<>'active' and a.status in ('dispatched','unknown')
    for update of j,a;
  if not found then return false; end if;
  update public.generation_jobs set abandoned_at=coalesce(abandoned_at,clock_timestamp()),
    exhibition_release=jsonb_build_object('reason','provider_terminal_reviewed','released_at',clock_timestamp())
    where generation_id=p_generation;
  -- Preserve unknown billing and the reserved cost. No provider status or price
  -- can be inferred from a reviewed terminal reference alone.
  update public.exhibition_api_attempts set status='unknown',
    finished_at=coalesce(finished_at,clock_timestamp()) where attempt_id=p_attempt;
  insert into public.exhibition_dashboard_events(owner_id,experience_id,generation_id,category,event_type,payload)
    values(p_owner,selected_experience,p_generation,'admin','provider_terminal_reviewed',
      jsonb_build_object('attemptId',p_attempt,'reference',p_evidence_reference,'operator',current_user));
  return true;
end $$;

create function public.reset_guarded_exhibition_experience(
  p_owner uuid,p_session uuid,p_experience uuid,p_revision bigint
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  screen public.exhibition_remote_session%rowtype;
begin
  if p_session is null or p_experience is null or p_revision is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner) then return false; end if;
  select * into screen from public.exhibition_remote_session
    where id and owner_id=p_owner and session_id=p_session for update;
  if not found or screen.experience_id is distinct from p_experience or screen.revision is distinct from p_revision then
    return false;
  end if;
  if not exists(select 1 from public.exhibition_experiences where experience_id=p_experience
    and owner_id=p_owner and session_id=p_session and status='active') then return false; end if;
  perform public.close_exhibition_experience(p_experience,'reset');
  perform pg_catalog.set_config('spaceee.guardian_state','on',true);
  update public.exhibition_remote_session set experience_id=null,revision=revision+1,updated_at=clock_timestamp(),
    state='{"stage":"selection","spaceType":null,"materialIds":[],"generationStatus":"idle","generationId":null}'::jsonb
    where id;
  insert into public.exhibition_dashboard_events(owner_id,experience_id,category,event_type,payload)
    values(p_owner,p_experience,'admin','experience_reset',jsonb_build_object('previousRevision',p_revision));
  return true;
end $$;

-- A stale resume confirmation must not override a newer emergency stop.
alter function public.set_exhibition_runtime_mode(uuid,text) rename to set_exhibition_runtime_mode_p1;
create function public.set_exhibition_runtime_mode(p_owner uuid,p_mode text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_mode is null or p_mode not in ('paused','stopped') then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if p_mode='paused' and exists(
    select 1 from public.exhibition_runtime where id and owner_id=p_owner and mode='stopped'
  ) then return true; end if;
  return public.set_exhibition_runtime_mode_p1(p_owner,p_mode);
end $$;

create function public.resume_guarded_exhibition_runtime(p_owner uuid,p_expected_updated_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner
    and updated_at=p_expected_updated_at) then return false; end if;
  return public.set_exhibition_runtime_mode_p1(p_owner,'running');
end $$;

-- Keep the old operator workflow available only for legacy jobs.
alter function public.release_reviewed_exhibition_generation(uuid,timestamptz,text)
  rename to release_reviewed_legacy_exhibition_generation;
create function public.release_reviewed_exhibition_generation(uuid,timestamptz,text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if exists(select 1 from public.generation_jobs where generation_id=$1 and experience_id is not null) then
    return false;
  end if;
  return public.release_reviewed_legacy_exhibition_generation($1,$2,$3);
end $$;

revoke all on function public.exhibition_has_unresolved_dispatch(uuid),
  public.reconcile_closed_exhibition_jobs(uuid),
  public.reserve_guarded_exhibition_generation_p1(uuid,text,uuid,uuid,uuid,text,jsonb),
  public.admit_guarded_exhibition_attempt_p1(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid),
  public.reserve_guarded_exhibition_generation(uuid,text,uuid,uuid,uuid,text,jsonb),
  public.admit_guarded_exhibition_attempt(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid),
  public.reset_guarded_exhibition_experience(uuid,uuid,uuid,bigint),
  public.set_exhibition_runtime_mode(uuid,text),
  public.set_exhibition_runtime_mode_p1(uuid,text),
  public.resume_guarded_exhibition_runtime(uuid,timestamptz),
  public.review_guarded_exhibition_dispatch(uuid,uuid,uuid,timestamptz,text),
  public.release_reviewed_exhibition_generation(uuid,timestamptz,text),
  public.release_reviewed_legacy_exhibition_generation(uuid,timestamptz,text)
  from public,anon,authenticated,service_role;
grant execute on function public.reserve_guarded_exhibition_generation(uuid,text,uuid,uuid,uuid,text,jsonb),
  public.reset_guarded_exhibition_experience(uuid,uuid,uuid,bigint),
  public.set_exhibition_runtime_mode(uuid,text),
  public.resume_guarded_exhibition_runtime(uuid,timestamptz),
  public.admit_guarded_exhibition_attempt(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid) to service_role;

commit;
