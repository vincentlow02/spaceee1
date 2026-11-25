begin;

-- The lifecycle migration replaced the named error-code constraint but left
-- the original unnamed check, which rejects an error code on needs_review.
alter table public.generation_jobs drop constraint if exists generation_jobs_check1;
alter table public.generation_jobs add constraint generation_jobs_error_code_format
  check (error_code is null or error_code ~ '^[A-Z][A-Z0-9_]{0,63}$');

-- One exhibition per Supabase database. Only a database operator can release an unresolved job.
alter table public.generation_jobs add column if not exists exhibition_release jsonb;

create or replace function public.reserve_exhibition_generation(p_generation_id uuid, p_owner_id uuid, p_planner_mode text)
returns text language plpgsql security definer set search_path = '' as $$
declare existing_owner uuid;
begin
  if p_generation_id is null or p_owner_id is null or p_planner_mode is distinct from 'direct' then
    raise exception 'Invalid reservation';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Exhibition reservation requires READ COMMITTED isolation';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  select owner_id into existing_owner from public.generation_jobs where generation_id=p_generation_id;
  if found then
    if existing_owner = p_owner_id then return 'duplicate'; end if;
    return 'occupied';
  end if;
  if exists (
    select 1 from public.generation_jobs
    where status in ('running','image_generated','needs_review') and exhibition_release is null
  ) then
    return 'occupied';
  end if;
  insert into public.generation_jobs(generation_id,owner_id,planner_mode,status)
    values (p_generation_id,p_owner_id,p_planner_mode,'running');
  return 'reserved';
end;
$$;
revoke all on function public.reserve_exhibition_generation(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_exhibition_generation(uuid,uuid,text) to service_role;

-- Evidence of provider and application completion must be checked by the operator first.
create or replace function public.release_reviewed_exhibition_generation(
  p_generation_id uuid, p_expected_updated_at timestamptz, p_evidence text
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(length(btrim(p_evidence)),0) not between 12 and 500 then
    raise exception 'Record the evidence that the prior generation has ended';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  update public.generation_jobs
    set exhibition_release = jsonb_build_object(
      'released_at', clock_timestamp(), 'released_by', current_user, 'evidence', btrim(p_evidence)
    )
    where generation_id = p_generation_id and updated_at = p_expected_updated_at
      and status in ('running','image_generated','needs_review') and exhibition_release is null;
  return found;
end;
$$;
revoke all on function public.release_reviewed_exhibition_generation(uuid,timestamptz,text)
  from public, anon, authenticated, service_role;

commit;
