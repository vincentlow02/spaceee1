begin;

create or replace function public.claim_space_generation() returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return false; end if;

  insert into public.space_generation_budget(bucket,window_start,count)
    values ('global',date_trunc('day',now()),1)
    on conflict(bucket) do update set
      count=case when public.space_generation_budget.window_start=date_trunc('day',now())
        then public.space_generation_budget.count+1 else 1 end,
      window_start=date_trunc('day',now());
  insert into public.space_generation_budget(bucket,window_start,count)
    values (auth.uid()::text,date_trunc('day',now()),1)
    on conflict(bucket) do update set
      count=case when public.space_generation_budget.window_start=date_trunc('day',now())
        then public.space_generation_budget.count+1 else 1 end,
      window_start=date_trunc('day',now());

  return true;
end
$$;

revoke all on function public.claim_space_generation() from public, anon;
grant execute on function public.claim_space_generation() to authenticated;

create or replace function public.enqueue_generation_job(
  p_generation_id uuid,
  p_owner_id uuid,
  p_planner_mode text,
  p_request_ciphertext jsonb
) returns table(accepted boolean, queue_status text, quota_claimed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_queue_status text;
  existing_owner_id uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required';
  end if;
  if p_generation_id is null or p_owner_id is null
    or p_planner_mode not in ('legacy','agent')
    or jsonb_typeof(p_request_ciphertext) <> 'object'
    or p_request_ciphertext->>'version' <> '1'
    or not (p_request_ciphertext ?& array['iv','tag','ciphertext']) then
    raise exception 'Invalid generation queue input';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_generation_id::text,0));
  select queue.queue_status,queue.owner_id
    into existing_queue_status,existing_owner_id
  from public.generation_job_queue queue
  where queue.generation_id = p_generation_id;
  if found then
    if existing_owner_id <> p_owner_id then
      return query select false,'already_exists'::text,false;
      return;
    end if;
    return query select false,existing_queue_status,false;
    return;
  end if;
  if exists (select 1 from public.generation_jobs job where job.generation_id = p_generation_id) then
    return query select false,'already_exists'::text,false;
    return;
  end if;

  insert into public.generation_jobs(generation_id,owner_id,planner_mode,status)
    values (p_generation_id,p_owner_id,p_planner_mode,'running');

  insert into public.space_generation_budget(bucket,window_start,count)
    values ('global',date_trunc('day',now()),1)
    on conflict(bucket) do update set
      count=case when public.space_generation_budget.window_start=date_trunc('day',now())
        then public.space_generation_budget.count+1 else 1 end,
      window_start=date_trunc('day',now());
  insert into public.space_generation_budget(bucket,window_start,count)
    values (p_owner_id::text,date_trunc('day',now()),1)
    on conflict(bucket) do update set
      count=case when public.space_generation_budget.window_start=date_trunc('day',now())
        then public.space_generation_budget.count+1 else 1 end,
      window_start=date_trunc('day',now());

  insert into public.generation_job_queue(
    generation_id,owner_id,planner_mode,request_ciphertext
  ) values (p_generation_id,p_owner_id,p_planner_mode,p_request_ciphertext);
  return query select true,'queued'::text,true;
end
$$;

revoke all on function public.enqueue_generation_job(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_generation_job(uuid,uuid,text,jsonb) to service_role;

commit;
