begin;

alter table public.generation_jobs add column provider_started_at timestamptz;

-- A durable, one-shot dispatch gate. The scheduler can be delayed between
-- reserving a row and reaching the provider.
create function public.begin_exhibition_provider_request(p_generation_id uuid, p_owner_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.generation_jobs
     set provider_started_at = clock_timestamp()
   where generation_id = p_generation_id and owner_id = p_owner_id
     and status = 'running' and exhibition_release is null
     and abandoned_at is null and provider_started_at is null;
  return found;
end;
$$;
revoke all on function public.begin_exhibition_provider_request(uuid,uuid) from public,anon,authenticated;
grant execute on function public.begin_exhibition_provider_request(uuid,uuid) to service_role;

create function public.dismiss_exhibition_generation(p_generation_id uuid, p_owner_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare job public.generation_jobs%rowtype;
begin
  if p_generation_id is null or p_owner_id is null then
    raise exception 'Invalid generation identity';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_generation_id::text, 0));
  select * into job from public.generation_jobs where generation_id=p_generation_id for update;
  if found then
    if job.owner_id <> p_owner_id then raise exception 'Generation owner mismatch'; end if;
    -- The visitor's decision suppresses delivery. It conveys no provider outcome.
    if job.abandoned_at is null then
      update public.generation_jobs set abandoned_at=clock_timestamp()
        where generation_id=p_generation_id and owner_id=p_owner_id;
    end if;
  else
    -- No caller acquired this ID before our atomic check. Fence a delayed POST
    -- without consuming the exhibition's capacity.
    insert into public.generation_jobs(generation_id,owner_id,planner_mode,status,abandoned_at,exhibition_release)
      values(p_generation_id,p_owner_id,'direct','running',clock_timestamp(),
        jsonb_build_object('reason','dismissed_before_reservation','released_at',clock_timestamp()));
  end if;
  return 'abandoned';
end;
$$;
revoke all on function public.dismiss_exhibition_generation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dismiss_exhibition_generation(uuid,uuid) to service_role;

-- Compatibility for an earlier application build after the migration. The
-- candidate calls the versioned RPC so it cannot invoke unsafe old SQL.
create or replace function public.abandon_exhibition_generation(p_generation_id uuid, p_owner_id uuid)
returns text language sql security invoker set search_path = '' as $$
  select public.dismiss_exhibition_generation(p_generation_id,p_owner_id);
$$;

commit;
