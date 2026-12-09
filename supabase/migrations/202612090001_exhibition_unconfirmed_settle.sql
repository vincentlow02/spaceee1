begin;

-- Soft occupancy release reasons: unknown cost stays on the ledger, but the
-- exhibition may accept a different generation_id. Never treat these as proof
-- that the upstream provider cancelled.
create or replace function public.exhibition_occupancy_released(p_release jsonb)
returns boolean language sql immutable as $$
  select coalesce(p_release->>'reason','') in (
    'provider_terminal_reviewed',
    'provider_unconfirmed',
    'provider_late_rejected'
  );
$$;

create or replace function public.exhibition_has_unresolved_dispatch(p_owner uuid)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from public.exhibition_api_attempts a
    join public.generation_jobs j on j.generation_id=a.generation_id
    where j.owner_id=p_owner and a.status in ('dispatched','unknown')
      and not public.exhibition_occupancy_released(j.exhibition_release)
  );
$$;

create or replace function public.finish_guarded_exhibition_attempt(
  p_attempt uuid,p_generation uuid,p_status text,p_provider_request_id text,p_usage jsonb,p_has_response boolean,p_error text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  safe_usage jsonb;
  estimated boolean;
  settled boolean := false;
begin
  if p_status not in ('completed','failed','unknown','not_dispatched') or p_status is null then return false; end if;
  if jsonb_typeof(p_usage) is distinct from 'object' then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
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
  settled := found;
  if not settled then
    -- A terminal result whose ACK was lost may be retried with the same status.
    settled := exists(select 1 from public.exhibition_api_attempts where attempt_id=p_attempt
      and generation_id=p_generation and status=p_status);
  end if;
  if not settled then return false; end if;

  -- Atomically clear occupancy for a settled unknown outcome without clearing
  -- reserved_cost_micros or rewriting cost_status away from unknown.
  if p_status='unknown' then
    update public.generation_jobs
      set exhibition_release=coalesce(exhibition_release,
            jsonb_build_object('reason','provider_unconfirmed','released_at',clock_timestamp()))
    where generation_id=p_generation
      and not public.exhibition_occupancy_released(exhibition_release);
  end if;
  return true;
end;
$$;

-- Late provider success after the exhibition visible deadline: keep completed
-- billing evidence, refuse republication by leaving preview unpublished, and
-- free occupancy so the next experience can reserve.
create or replace function public.release_guarded_exhibition_occupancy(
  p_generation uuid, p_reason text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_reason is distinct from 'provider_late_rejected' then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(
    select 1 from public.exhibition_api_attempts
    where generation_id=p_generation and status in ('completed','unknown','failed')
  ) then return false; end if;
  update public.generation_jobs
    set exhibition_release=jsonb_build_object('reason',p_reason,'released_at',clock_timestamp()),
        abandoned_at=coalesce(abandoned_at,clock_timestamp())
  where generation_id=p_generation
    and not public.exhibition_occupancy_released(exhibition_release);
  return found;
end;
$$;

revoke all on function public.exhibition_occupancy_released(jsonb),
  public.exhibition_has_unresolved_dispatch(uuid),
  public.finish_guarded_exhibition_attempt(uuid,uuid,text,text,jsonb,boolean,text),
  public.release_guarded_exhibition_occupancy(uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.finish_guarded_exhibition_attempt(uuid,uuid,text,text,jsonb,boolean,text),
  public.release_guarded_exhibition_occupancy(uuid,text) to service_role;

commit;
