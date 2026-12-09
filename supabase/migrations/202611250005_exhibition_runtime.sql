begin;

-- An operator runs this explicitly after pausing and draining legacy paid
-- endpoints. The migration never turns on exhibition mode by itself.
create function public.provision_exhibition_guardian(
  p_owner uuid,p_start timestamptz,p_end timestamptz,p_daily bigint,p_total bigint,p_per_attempt bigint
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if p_start is null or p_end is null or p_start>=p_end or p_daily is null or p_total is null or p_per_attempt is null then
    raise exception 'Explicit exhibition window and limits are required';
  end if;
  if exists(select 1 from public.generation_jobs
      where status in ('running','image_generated','needs_review') and exhibition_release is null) then
    raise exception 'Resolve outstanding legacy generations before activation';
  end if;
  if exists(select 1 from public.exhibition_remote_session where id and owner_id<>p_owner) then
    raise exception 'Exhibition owner does not match the pairing session';
  end if;
  insert into public.exhibition_runtime(owner_id,mode,starts_at,ends_at,daily_limit_micros,
    exhibition_limit_micros,attempt_cost_micros)
    values(p_owner,'stopped',p_start,p_end,p_daily,p_total,p_per_attempt);
  perform pg_catalog.set_config('spaceee.guardian_state','on',true);
  update public.exhibition_remote_session set display_hash=null,display_expires_at=null,
    pairing_expires_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp(),
    state='{"stage":"selection","spaceType":null,"materialIds":[],"generationStatus":"idle","generationId":null}'
    where id;
end;
$$;
revoke all on function public.provision_exhibition_guardian(uuid,timestamptz,timestamptz,bigint,bigint,bigint)
  from public,anon,authenticated,service_role;

create function public.set_exhibition_runtime_mode(p_owner uuid,p_mode text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare current_mode text;
declare active_experience uuid;
begin
  if p_mode is null or p_mode not in ('running','paused','stopped') then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  select mode into current_mode from public.exhibition_runtime where id and owner_id=p_owner;
  if not found then return false; end if;
  if current_mode=p_mode then return true; end if;
  update public.exhibition_runtime set mode=p_mode,updated_at=clock_timestamp() where id;
  if p_mode='stopped' then
    select experience_id into active_experience from public.exhibition_remote_session where id for update;
    perform public.close_exhibition_experience(active_experience,'reset');
    perform pg_catalog.set_config('spaceee.guardian_state','on',true);
    update public.exhibition_remote_session set experience_id=null,revision=revision+1,updated_at=clock_timestamp(),
      state='{"stage":"selection","spaceType":null,"materialIds":[],"generationStatus":"idle","generationId":null}'
      where id;
  end if;
  return true;
end;
$$;
revoke all on function public.set_exhibition_runtime_mode(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.set_exhibition_runtime_mode(uuid,text) to service_role;

create function public.dismiss_guarded_exhibition_generation(p_owner uuid,p_controller text,p_generation uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare current_experience uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not public.exhibition_controller_authorized(p_owner,p_controller) then return false; end if;
  select e.experience_id into current_experience from public.exhibition_experiences e
    join public.exhibition_remote_session s on s.experience_id=e.experience_id
    where s.id and s.owner_id=p_owner and e.owner_id=p_owner and e.generation_id=p_generation and e.status='active';
  if not found then return true; end if;
  perform pg_catalog.set_config('spaceee.guardian_reserve','on',true);
  insert into public.generation_jobs(generation_id,owner_id,planner_mode,status,experience_id,abandoned_at,exhibition_release)
    values(p_generation,p_owner,'direct','running',current_experience,clock_timestamp(),
      jsonb_build_object('reason','dismissed_before_reservation','released_at',clock_timestamp()))
    on conflict(generation_id) do update set abandoned_at=clock_timestamp()
      where generation_jobs.owner_id=p_owner and generation_jobs.experience_id=current_experience
        and generation_jobs.exhibition_release is null and generation_jobs.abandoned_at is null;
  return true;
end;
$$;
revoke all on function public.dismiss_guarded_exhibition_generation(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.dismiss_guarded_exhibition_generation(uuid,text,uuid) to service_role;

alter function public.dismiss_exhibition_generation(uuid,uuid) rename to dismiss_legacy_exhibition_generation;
revoke all on function public.dismiss_legacy_exhibition_generation(uuid,uuid) from public,anon,authenticated,service_role;
create function public.dismiss_exhibition_generation(p_generation_id uuid,p_owner_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if exists(select 1 from public.exhibition_runtime) then raise exception 'Exhibition dismissal must use the Guardian'; end if;
  return public.dismiss_legacy_exhibition_generation(p_generation_id,p_owner_id);
end;
$$;
revoke all on function public.dismiss_exhibition_generation(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.dismiss_exhibition_generation(uuid,uuid) to service_role;

commit;
