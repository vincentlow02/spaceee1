begin;

-- Installed dormant. Provisioning the singleton in the final P1 migration
-- explicitly dedicates this database to the guarded paid exhibition path.
create table public.exhibition_runtime (
  id boolean primary key default true check (id),
  owner_id uuid not null references auth.users(id),
  mode text not null check (mode in ('running','paused','stopped')),
  updated_at timestamptz not null default clock_timestamp()
);

create table public.exhibition_experiences (
  experience_id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  owner_id uuid not null references auth.users(id),
  status text not null default 'active' check (status in ('active','completed','failed','exited','reset','expired')),
  stage text not null check (stage in ('selection','materials','generation','result')),
  space_type text,
  material_ids jsonb not null check (jsonb_typeof(material_ids) = 'array'),
  generation_id uuid unique,
  started_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  unique (experience_id, owner_id),
  check ((status = 'active') = (ended_at is null))
);
create unique index exhibition_one_active_experience on public.exhibition_experiences ((true)) where status = 'active';

alter table public.exhibition_remote_session add column experience_id uuid references public.exhibition_experiences(experience_id);
alter table public.generation_jobs add column experience_id uuid;
alter table public.generation_jobs add foreign key (experience_id, owner_id)
  references public.exhibition_experiences(experience_id, owner_id);

alter table public.exhibition_runtime enable row level security;
alter table public.exhibition_experiences enable row level security;
revoke all on public.exhibition_runtime, public.exhibition_experiences from public, anon, authenticated, service_role;
grant select on public.exhibition_runtime, public.exhibition_experiences to service_role;

create function public.close_exhibition_experience(p_experience uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.exhibition_experiences set status=p_status, ended_at=clock_timestamp()
   where experience_id=p_experience and status='active';
  -- Only an undispatched reservation can be safely made terminal here.
  update public.generation_jobs set status='failed', error_code='EXPERIENCE_ENDED', abandoned_at=clock_timestamp()
   where experience_id=p_experience and status='running' and provider_started_at is null;
  update public.generation_jobs set abandoned_at=clock_timestamp()
   where experience_id=p_experience and status in ('running','needs_review') and abandoned_at is null;
end;
$$;
revoke all on function public.close_exhibition_experience(uuid,text) from public, anon, authenticated, service_role;

create function public.expire_exhibition_experience(p_owner uuid, p_session uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare current_experience uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  select s.experience_id into current_experience from public.exhibition_remote_session s
    join public.exhibition_experiences e on e.experience_id=s.experience_id
    where s.id and s.owner_id=p_owner and s.session_id=p_session and e.status='active' and e.expires_at<=clock_timestamp()
    for update of s;
  if not found then return false; end if;
  perform public.close_exhibition_experience(current_experience,'expired');
  perform pg_catalog.set_config('spaceee.guardian_state','on',true);
  update public.exhibition_remote_session set experience_id=null, revision=revision+1, updated_at=clock_timestamp(),
    state='{"stage":"selection","spaceType":null,"materialIds":[],"generationStatus":"idle","generationId":null}'
    where id;
  return true;
end;
$$;
revoke all on function public.expire_exhibition_experience(uuid,uuid) from public, anon, authenticated, service_role;

-- Older deployments may still share this database. Once activated, their
-- direct writes cannot alter the authoritative visitor state.
create function public.fence_legacy_exhibition_state() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists(select 1 from public.exhibition_runtime) and current_setting('spaceee.guardian_state',true) is distinct from 'on'
    and (new.state is distinct from old.state or new.experience_id is distinct from old.experience_id
      or new.owner_id is distinct from old.owner_id or new.session_id is distinct from old.session_id) then
    raise exception 'Exhibition state must use the Guardian';
  end if;
  return new;
end;
$$;
create trigger fence_legacy_exhibition_state before update on public.exhibition_remote_session
  for each row execute function public.fence_legacy_exhibition_state();

create function public.apply_exhibition_experience_state(
  p_owner uuid, p_session uuid, p_revision bigint, p_experience uuid, p_state jsonb, p_end boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  screen public.exhibition_remote_session%rowtype;
  next_experience uuid;
  old_stage text;
  next_stage text := p_state->>'stage';
  next_status text := p_state->>'generationStatus';
  next_generation uuid := (p_state->>'generationId')::uuid;
  mode text;
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  select r.mode into mode from public.exhibition_runtime r where r.id and r.owner_id=p_owner;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if public.expire_exhibition_experience(p_owner,p_session) then return jsonb_build_object('status','conflict'); end if;
  select * into screen from public.exhibition_remote_session where id and owner_id=p_owner and session_id=p_session for update;
  if not found or screen.revision is distinct from p_revision or screen.experience_id is distinct from p_experience then
    return jsonb_build_object('status','conflict');
  end if;

  old_stage := screen.state->>'stage';
  next_experience := screen.experience_id;
  if next_stage is null or next_stage not in ('selection','materials','generation','result')
     or p_state ? 'lastResult' or jsonb_typeof(p_state->'materialIds') is distinct from 'array'
     or (p_end and next_stage<>'selection')
     or (old_stage='selection' and next_stage not in ('selection','materials'))
     or (old_stage='materials' and next_stage='result')
     or (old_stage='generation' and next_stage='materials' and screen.state->>'generationStatus'<>'error')
     or (old_stage='result' and next_stage not in ('selection','result'))
     or (old_stage='materials' and next_stage in ('materials','generation') and
          p_state->>'spaceType' is distinct from screen.state->>'spaceType')
     or (old_stage='materials' and next_stage='generation' and
          (next_status <> 'generating' or p_state->'materialIds' is distinct from screen.state->'materialIds'))
     or (next_stage='generation' and (next_status is null or next_status not in ('generating','error')))
     or (old_stage='generation' and next_stage='generation' and screen.state->>'generationStatus'='error' and next_status<>'error')
     or (old_stage in ('generation','result') and next_stage in ('generation','result') and
          (next_generation::text is distinct from screen.state->>'generationId'
           or p_state->>'spaceType' is distinct from screen.state->>'spaceType'
           or p_state->'materialIds' is distinct from screen.state->'materialIds')) then
    return jsonb_build_object('status','invalid');
  end if;
  if next_stage='generation' and next_status='error' and exists(
    select 1 from public.generation_jobs j where j.generation_id=next_generation
      and j.experience_id=next_experience and j.status in ('running','image_generated') and j.abandoned_at is null
  ) then return jsonb_build_object('status','invalid'); end if;
  if next_stage='result' and not exists(
    select 1 from public.generation_jobs j
    where j.generation_id=next_generation and j.experience_id=next_experience and j.owner_id=p_owner
      and j.abandoned_at is null and (
        (next_status='success' and j.status='saved' and j.history_version_id is not null)
        or (next_status='preview_ready' and exists(select 1 from public.exhibition_previews p
            where p.generation_id=j.generation_id and p.session_id=p_session and p.expires_at>clock_timestamp()))
      )
    ) then return jsonb_build_object('status','invalid'); end if;
  if mode='stopped' and next_stage<>'selection' then return jsonb_build_object('status','stopped'); end if;

  if next_experience is not null and (
    (next_stage='selection' and (p_end or old_stage<>'selection')) or
    (old_stage='generation' and next_stage='materials')
  ) then
    perform public.close_exhibition_experience(next_experience,
      case when old_stage='result' then 'completed'
        when screen.state->>'generationStatus'='error' then 'failed' else 'exited' end);
    next_experience := null;
  end if;

  if next_experience is null and not p_end and
     (next_stage='materials' or (next_stage='selection' and old_stage='selection' and p_state ? 'featuredSpace')) then
    if mode='stopped' then return jsonb_build_object('status','stopped'); end if;
    insert into public.exhibition_experiences(session_id,owner_id,stage,material_ids,expires_at,space_type)
      values(p_session,p_owner,next_stage,p_state->'materialIds',clock_timestamp()+interval '15 minutes',
        coalesce(p_state->>'spaceType',p_state->>'featuredSpace')) returning experience_id into next_experience;
  end if;

  if next_stage in ('generation','result') and next_experience is null then return jsonb_build_object('status','invalid'); end if;
  if next_generation is not null and exists(select 1 from public.exhibition_experiences
      where generation_id=next_generation and experience_id is distinct from next_experience) then
    return jsonb_build_object('status','invalid');
  end if;
  update public.exhibition_experiences set stage=next_stage,
    space_type=coalesce(p_state->>'spaceType',p_state->>'featuredSpace',space_type),
    material_ids=p_state->'materialIds', generation_id=next_generation,
    expires_at=clock_timestamp()+interval '15 minutes'
    where experience_id=next_experience and status='active';
  perform pg_catalog.set_config('spaceee.guardian_state','on',true);
  update public.exhibition_remote_session set state=p_state, experience_id=next_experience,
    revision=revision+1, updated_at=clock_timestamp() where id
    returning * into screen;
  return jsonb_build_object('status','ok','state',screen.state,'revision',screen.revision,
    'experienceId',screen.experience_id,'displayHash',screen.display_hash);
end;
$$;
revoke all on function public.apply_exhibition_experience_state(uuid,uuid,bigint,uuid,jsonb,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.apply_exhibition_experience_state(uuid,uuid,bigint,uuid,jsonb,boolean) to service_role;

commit;
