begin;

create function public.exhibition_generation_is_current(
  p_owner uuid,p_session uuid,p_experience uuid,p_generation uuid,p_space text,p_materials jsonb
) returns boolean language sql volatile security definer set search_path = '' as $$
  select exists(
    select 1 from public.exhibition_remote_session s
    join public.exhibition_experiences e on e.experience_id=s.experience_id and e.owner_id=s.owner_id
    where s.id and s.owner_id=p_owner and s.session_id=p_session and e.session_id=p_session
      and e.experience_id=p_experience and e.status='active' and e.expires_at>clock_timestamp()
      and e.stage='generation' and e.generation_id=p_generation
      and e.space_type=p_space and e.material_ids=p_materials
      and s.state->>'stage'='generation' and s.state->>'generationStatus'='generating'
  );
$$;

create function public.reserve_guarded_exhibition_generation(
  p_owner uuid,p_controller text,p_session uuid,p_experience uuid,p_generation uuid,p_space text,p_materials jsonb
) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not public.exhibition_controller_authorized(p_owner,p_controller) then return 'unauthorized'; end if;
  if not exists(select 1 from public.exhibition_runtime where id and mode='running') then return 'paused'; end if;
  if not public.exhibition_generation_is_current(p_owner,p_session,p_experience,p_generation,p_space,p_materials) then
    return 'stale';
  end if;
  if exists(select 1 from public.generation_jobs where generation_id=p_generation) then
    if exists(select 1 from public.generation_jobs where generation_id=p_generation and owner_id=p_owner
      and experience_id=p_experience) then return 'duplicate'; end if;
    return 'stale';
  end if;
  if exists(select 1 from public.generation_jobs
      where status in ('running','image_generated','needs_review') and exhibition_release is null) then
    return 'occupied';
  end if;
  perform pg_catalog.set_config('spaceee.guardian_reserve','on',true);
  insert into public.generation_jobs(generation_id,owner_id,planner_mode,status,experience_id)
    values(p_generation,p_owner,'direct','running',p_experience);
  return 'reserved';
end;
$$;

-- Covers older inline and historical queue reservation APIs on a shared DB.
create function public.fence_legacy_exhibition_job() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('spaceee.guardian_reserve',true) is distinct from 'on' then
    perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
    if exists(select 1 from public.exhibition_runtime) then
      raise exception 'Exhibition reservation must use the Guardian';
    end if;
  end if;
  return new;
end;
$$;
create trigger fence_legacy_exhibition_job before insert on public.generation_jobs
  for each row execute function public.fence_legacy_exhibition_job();

create or replace function public.begin_exhibition_provider_request(p_generation_id uuid,p_owner_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if exists(select 1 from public.exhibition_runtime) then return false; end if;
  update public.generation_jobs set provider_started_at=clock_timestamp()
   where generation_id=p_generation_id and owner_id=p_owner_id and status='running'
     and exhibition_release is null and abandoned_at is null and provider_started_at is null;
  return found;
end;
$$;

create function public.issue_guarded_exhibition_pairing(p_owner uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare screen public.exhibition_remote_session%rowtype;
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner) then return null; end if;
  perform pg_catalog.set_config('spaceee.guardian_state','on',true);
  insert into public.exhibition_remote_session(owner_id,session_id,pairing_hash,pairing_expires_at)
    values(p_owner,gen_random_uuid(),p_hash,clock_timestamp()+interval '5 minutes')
  on conflict(id) do update set pairing_hash=excluded.pairing_hash,pairing_expires_at=excluded.pairing_expires_at,
    display_hash=null,display_expires_at=null,revision=public.exhibition_remote_session.revision+1,
    updated_at=clock_timestamp() where public.exhibition_remote_session.owner_id=p_owner returning * into screen;
  if not found then return null; end if;
  return jsonb_build_object('sessionId',screen.session_id,'state',screen.state,'revision',screen.revision,
    'experienceId',screen.experience_id,'expiresAt',screen.pairing_expires_at);
end;
$$;

create function public.claim_guarded_exhibition_pairing(p_hash text,p_display_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(select 1 from public.exhibition_runtime) then return null; end if;
  perform pg_catalog.set_config('spaceee.guardian_state','on',true);
  update public.exhibition_remote_session set display_hash=p_display_hash,
    display_expires_at=clock_timestamp()+interval '24 hours'
    where id and pairing_hash=p_hash and display_hash is null and pairing_expires_at>clock_timestamp()
    returning session_id into result;
  return result;
end;
$$;

create or replace function public.fence_legacy_exhibition_state() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists(select 1 from public.exhibition_runtime) and current_setting('spaceee.guardian_state',true) is distinct from 'on'
     and (tg_op='INSERT' or new.state is distinct from old.state or new.experience_id is distinct from old.experience_id
       or new.owner_id is distinct from old.owner_id or new.session_id is distinct from old.session_id
       or new.display_hash is distinct from old.display_hash or new.display_expires_at is distinct from old.display_expires_at
       or new.pairing_hash is distinct from old.pairing_hash or new.pairing_expires_at is distinct from old.pairing_expires_at) then
    raise exception 'Exhibition state must use the Guardian';
  end if;
  return new;
end;
$$;
drop trigger fence_legacy_exhibition_state on public.exhibition_remote_session;
create trigger fence_legacy_exhibition_state before insert or update on public.exhibition_remote_session
  for each row execute function public.fence_legacy_exhibition_state();

revoke all on function public.exhibition_generation_is_current(uuid,uuid,uuid,uuid,text,jsonb),
  public.reserve_guarded_exhibition_generation(uuid,text,uuid,uuid,uuid,text,jsonb),
  public.issue_guarded_exhibition_pairing(uuid,text),public.claim_guarded_exhibition_pairing(text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.reserve_guarded_exhibition_generation(uuid,text,uuid,uuid,uuid,text,jsonb),
  public.issue_guarded_exhibition_pairing(uuid,text),public.claim_guarded_exhibition_pairing(text,text) to service_role;

commit;
