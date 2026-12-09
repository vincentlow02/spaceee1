begin;

alter table public.exhibition_runtime
  add column starts_at timestamptz,
  add column ends_at timestamptz,
  add column daily_limit_micros bigint check (daily_limit_micros between 0 and 9007199254740991),
  add column exhibition_limit_micros bigint check (exhibition_limit_micros between 0 and 9007199254740991),
  add column attempt_cost_micros bigint check (attempt_cost_micros between 1 and 9007199254740991),
  add check (ends_at > starts_at);

create table public.exhibition_api_attempts (
  attempt_id uuid primary key default gen_random_uuid(),
  generation_id uuid not null unique references public.generation_jobs(generation_id),
  experience_id uuid not null references public.exhibition_experiences(experience_id),
  provider text not null check (provider='qwen'),
  model text not null check (model ~ '^[a-z0-9][a-z0-9.-]{0,63}$'),
  provider_request_id text check (provider_request_id ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
  status text not null check (status in ('not_dispatched','dispatched','completed','failed','unknown')),
  dispatched_at timestamptz not null,
  response_at timestamptz,
  finished_at timestamptz,
  usage jsonb not null default '{}' check (jsonb_typeof(usage)='object' and octet_length(usage::text)<=512),
  reserved_cost_micros bigint not null check (reserved_cost_micros>0),
  estimated_cost_micros bigint check (estimated_cost_micros>=0),
  confirmed_cost_micros bigint check (confirmed_cost_micros>=0),
  cost_status text not null default 'unknown' check (cost_status in ('unknown','estimated','confirmed','not_applicable')),
  error_code text check (error_code ~ '^[A-Z][A-Z0-9_]{0,63}$')
);
create index exhibition_api_attempts_dispatched_at on public.exhibition_api_attempts(dispatched_at);
alter table public.exhibition_api_attempts enable row level security;
revoke all on public.exhibition_api_attempts from public,anon,authenticated,service_role;
grant select on public.exhibition_api_attempts to service_role;

create function public.admit_guarded_exhibition_attempt(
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
  if settings.starts_at is null or settings.ends_at is null or now_at<settings.starts_at or now_at>=settings.ends_at
     or settings.daily_limit_micros is null or settings.exhibition_limit_micros is null or settings.attempt_cost_micros is null then
    return jsonb_build_object('status','unavailable');
  end if;
  if p_model is distinct from 'qwen-image-2.1-turbo' or
     not public.exhibition_generation_is_current(p_owner,p_session,p_experience,p_generation,p_space,p_materials) then
    return jsonb_build_object('status','stale');
  end if;
  if not exists(select 1 from public.generation_jobs where generation_id=p_generation and owner_id=p_owner
       and experience_id=p_experience and status='running' and abandoned_at is null and provider_started_at is null and exhibition_release is null)
     or exists(select 1 from public.exhibition_api_attempts where generation_id=p_generation) then
    return jsonb_build_object('status','duplicate');
  end if;

  day_start := date_trunc('day',now_at at time zone 'UTC') at time zone 'UTC';
  select coalesce(sum(greatest(reserved_cost_micros,coalesce(confirmed_cost_micros,0))) filter (where dispatched_at>=day_start),0),
      coalesce(sum(greatest(reserved_cost_micros,coalesce(confirmed_cost_micros,0))),0)
    into day_cost,exhibition_cost from public.exhibition_api_attempts
    where status<>'not_dispatched' and dispatched_at>=settings.starts_at and dispatched_at<settings.ends_at;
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

create function public.finish_guarded_exhibition_attempt(
  p_attempt uuid,p_generation uuid,p_status text,p_provider_request_id text,p_usage jsonb,p_has_response boolean,p_error text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  safe_usage jsonb;
  estimated boolean;
begin
  if p_status not in ('completed','failed','unknown','not_dispatched') or p_status is null then return false; end if;
  if jsonb_typeof(p_usage) is distinct from 'object' then return false; end if;
  select coalesce(jsonb_object_agg(key,value),'{}') into safe_usage from jsonb_each(p_usage)
    where key in ('reported_image_count','image_count','input_tokens','output_tokens','reasoning_tokens','http_status')
      and jsonb_typeof(value)='number' and value::text ~ '^[0-9]{1,9}$';
  estimated := p_status='completed' and (safe_usage->>'reported_image_count')='1' and (safe_usage->>'image_count')='1';
  update public.exhibition_api_attempts set status=p_status,
    provider_request_id=case when p_provider_request_id ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' then p_provider_request_id end,
    usage=safe_usage,response_at=case when p_has_response then clock_timestamp() end,finished_at=clock_timestamp(),
    error_code=case when p_error ~ '^[A-Z][A-Z0-9_]{0,63}$' then p_error end,
    estimated_cost_micros=case when estimated then reserved_cost_micros end,
    cost_status=case when p_status='not_dispatched' then 'not_applicable' when estimated then 'estimated' else 'unknown' end
    where attempt_id=p_attempt and generation_id=p_generation and status='dispatched';
  if found then return true; end if;
  -- A terminal result whose ACK was lost may be retried with the same status.
  return exists(select 1 from public.exhibition_api_attempts where attempt_id=p_attempt
    and generation_id=p_generation and status=p_status);
end;
$$;

create function public.fence_legacy_exhibition_previews() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists(select 1 from public.exhibition_runtime)
     and current_setting('spaceee.guardian_publish',true) is distinct from 'on' then
    raise exception 'Exhibition publication must use the Guardian';
  end if;
  return new;
end;
$$;
create trigger fence_legacy_exhibition_previews before insert on public.exhibition_previews
  for each row execute function public.fence_legacy_exhibition_previews();

create function public.publish_guarded_exhibition_preview(
  p_session_id uuid,p_owner_id uuid,p_generation_id uuid,p_provider_url text,p_space_type text,
  p_material_ids text[],p_experience_id uuid
) returns table(preview_expires_at timestamptz,display_hash text,revision bigint)
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner_id and mode<>'stopped')
    or not public.exhibition_generation_is_current(p_owner_id,p_session_id,p_experience_id,p_generation_id,p_space_type,to_jsonb(p_material_ids))
    or not exists(select 1 from public.exhibition_api_attempts where generation_id=p_generation_id
      and experience_id=p_experience_id and status='completed') then
    raise exception 'Experience cannot publish a preview';
  end if;
  perform pg_catalog.set_config('spaceee.guardian_publish','on',true);
  return query select * from public.publish_exhibition_preview(
    p_session_id,p_owner_id,p_generation_id,p_provider_url,p_space_type,p_material_ids);
end;
$$;

revoke all on function public.admit_guarded_exhibition_attempt(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid),
  public.finish_guarded_exhibition_attempt(uuid,uuid,text,text,jsonb,boolean,text),
  public.publish_guarded_exhibition_preview(uuid,uuid,uuid,text,text,text[],uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.admit_guarded_exhibition_attempt(uuid,text,uuid,uuid,uuid,text,jsonb,text,uuid),
  public.finish_guarded_exhibition_attempt(uuid,uuid,text,text,jsonb,boolean,text),
  public.publish_guarded_exhibition_preview(uuid,uuid,uuid,text,text,text[],uuid) to service_role;

commit;
