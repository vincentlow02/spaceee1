begin;

create table public.generation_job_queue (
  generation_id uuid primary key references public.generation_jobs(generation_id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  planner_mode text not null check (planner_mode in ('legacy','agent')),
  queue_status text not null default 'queued'
    check (queue_status in ('queued','claimed','running','succeeded','failed','needs_review')),
  phase text not null default 'queued'
    check (phase in ('queued','claimed','planning','image_in_flight','finished')),
  request_ciphertext jsonb,
  result_ciphertext jsonb,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  lease_owner text,
  lease_token uuid,
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  progress_stage text not null default 'queued'
    check (progress_stage in ('queued','planning','image','completed','failed','needs_review')),
  error_code text check (error_code is null or error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (generation_id, owner_id)
    references public.generation_jobs(generation_id, owner_id) on delete cascade,
  check (
    (queue_status in ('queued','claimed','running') and request_ciphertext is not null)
    or queue_status in ('succeeded','failed','needs_review')
  ),
  check (
    (queue_status in ('claimed','running')
      and lease_owner is not null and lease_token is not null and lease_expires_at is not null)
    or (queue_status not in ('claimed','running')
      and lease_owner is null and lease_token is null and lease_expires_at is null)
  ),
  check ((queue_status = 'succeeded' and result_ciphertext is not null)
    or (queue_status <> 'succeeded' and result_ciphertext is null)),
  check ((queue_status in ('failed','needs_review') and error_code is not null)
    or (queue_status not in ('failed','needs_review') and error_code is null))
);

create index generation_job_queue_ready on public.generation_job_queue(created_at,generation_id)
  where queue_status = 'queued';
create index generation_job_queue_lease on public.generation_job_queue(lease_expires_at,generation_id)
  where queue_status in ('claimed','running');
create index generation_job_queue_owner_recent on public.generation_job_queue(owner_id,created_at desc);

alter table public.generation_job_queue enable row level security;
revoke all on public.generation_job_queue from public, anon, authenticated;
grant select, insert, update, delete on public.generation_job_queue to service_role;

create function public.enqueue_generation_job(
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
  total_count integer;
  user_count integer;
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
      window_start=date_trunc('day',now())
    returning count into total_count;
  insert into public.space_generation_budget(bucket,window_start,count)
    values (p_owner_id::text,date_trunc('day',now()),1)
    on conflict(bucket) do update set
      count=case when public.space_generation_budget.window_start=date_trunc('day',now())
        then public.space_generation_budget.count+1 else 1 end,
      window_start=date_trunc('day',now())
    returning count into user_count;
  if total_count > 100 or user_count > 10 then
    update public.generation_jobs
      set status='failed',error_code='QUOTA_LIMIT_REACHED'
      where generation_id=p_generation_id and status='running';
    return query select false,'quota_denied'::text,true;
    return;
  end if;

  insert into public.generation_job_queue(
    generation_id,owner_id,planner_mode,request_ciphertext
  ) values (p_generation_id,p_owner_id,p_planner_mode,p_request_ciphertext);
  return query select true,'queued'::text,true;
end
$$;

create function public.claim_generation_job(p_worker_id text,p_lease_seconds integer default 90)
returns setof public.generation_job_queue
language plpgsql
security definer
set search_path = ''
as $$
declare selected_id uuid;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required'; end if;
  if p_worker_id is null or length(p_worker_id) not between 1 and 128
    or p_lease_seconds not between 15 and 300 then raise exception 'Invalid worker lease'; end if;
  select queue.generation_id into selected_id
  from public.generation_job_queue queue
  where queue.queue_status = 'queued'
  order by queue.created_at,queue.generation_id
  for update skip locked
  limit 1;
  if selected_id is null then return; end if;
  return query
    update public.generation_job_queue queue
    set queue_status='claimed',phase='claimed',progress_stage='planning',
      attempt_count=queue.attempt_count+1,lease_owner=p_worker_id,lease_token=gen_random_uuid(),
      lease_expires_at=now()+make_interval(secs=>p_lease_seconds),heartbeat_at=now(),updated_at=now()
    where queue.generation_id=selected_id
    returning queue.*;
end
$$;

create function public.heartbeat_generation_job(
  p_generation_id uuid,p_lease_token uuid,p_lease_seconds integer default 90
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare affected integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required'; end if;
  if p_lease_seconds not between 15 and 300 then raise exception 'Invalid worker lease'; end if;
  update public.generation_job_queue
  set heartbeat_at=now(),lease_expires_at=now()+make_interval(secs=>p_lease_seconds),updated_at=now()
  where generation_id=p_generation_id and lease_token=p_lease_token
    and queue_status in ('claimed','running') and lease_expires_at>now();
  get diagnostics affected=row_count;
  return affected=1;
end
$$;

create function public.set_generation_job_phase(
  p_generation_id uuid,p_lease_token uuid,p_phase text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare affected integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required'; end if;
  if p_phase not in ('planning','image_in_flight') then raise exception 'Invalid job phase'; end if;
  update public.generation_job_queue
  set queue_status='running',phase=p_phase,
    progress_stage=case when p_phase='image_in_flight' then 'image' else 'planning' end,
    updated_at=now()
  where generation_id=p_generation_id and lease_token=p_lease_token
    and queue_status in ('claimed','running') and lease_expires_at>now()
    and (p_phase='planning' and phase='claimed' or p_phase='image_in_flight' and phase='planning');
  get diagnostics affected=row_count;
  return affected=1;
end
$$;

create function public.finish_generation_job(
  p_generation_id uuid,p_lease_token uuid,p_result_ciphertext jsonb
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare affected integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required'; end if;
  if jsonb_typeof(p_result_ciphertext)<>'object'
    or p_result_ciphertext->>'version'<>'1'
    or not (p_result_ciphertext ?& array['iv','tag','ciphertext']) then
    raise exception 'Invalid result ciphertext';
  end if;
  update public.generation_job_queue
  set queue_status='succeeded',phase='finished',request_ciphertext=null,
    result_ciphertext=p_result_ciphertext,progress_stage='completed',
    lease_owner=null,lease_token=null,lease_expires_at=null,heartbeat_at=null,
    updated_at=now()
  where generation_id=p_generation_id and lease_token=p_lease_token
    and queue_status='running' and phase='image_in_flight' and lease_expires_at>now();
  get diagnostics affected=row_count;
  if affected<>1 then return false; end if;
  update public.generation_jobs set status='image_generated',error_code=null
    where generation_id=p_generation_id and status='running';
  return true;
end
$$;

create function public.fail_generation_job(
  p_generation_id uuid,p_lease_token uuid,p_error_code text,p_needs_review boolean default false
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare affected integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required'; end if;
  if p_error_code is null or p_error_code !~ '^[A-Z][A-Z0-9_]{0,63}$' then
    raise exception 'Invalid generation job error';
  end if;
  update public.generation_job_queue
  set queue_status=case when p_needs_review then 'needs_review' else 'failed' end,
    phase='finished',request_ciphertext=null,result_ciphertext=null,
    progress_stage=case when p_needs_review then 'needs_review' else 'failed' end,
    error_code=p_error_code,lease_owner=null,lease_token=null,lease_expires_at=null,
    heartbeat_at=null,updated_at=now()
  where generation_id=p_generation_id and lease_token=p_lease_token
    and queue_status in ('claimed','running') and lease_expires_at>now();
  get diagnostics affected=row_count;
  if affected<>1 then return false; end if;
  if not p_needs_review then
    update public.generation_jobs set status='failed',error_code=p_error_code
      where generation_id=p_generation_id and status='running';
  end if;
  return true;
end
$$;

create function public.recover_expired_generation_jobs(p_limit integer default 50)
returns table(generation_id uuid,recovery text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Service role required'; end if;
  if p_limit not between 1 and 500 then raise exception 'Invalid recovery limit'; end if;
  return query
    with expired as (
      select queue.generation_id,queue.phase
      from public.generation_job_queue queue
      where queue.queue_status in ('claimed','running') and queue.lease_expires_at<=now()
      order by queue.lease_expires_at
      for update skip locked
      limit p_limit
    ), recovered as (
      update public.generation_job_queue queue
      set queue_status=case when expired.phase='claimed' then 'queued' else 'needs_review' end,
        phase=case when expired.phase='claimed' then 'queued' else 'finished' end,
        request_ciphertext=case when expired.phase='claimed' then queue.request_ciphertext else null end,
        progress_stage=case when expired.phase='claimed' then 'queued' else 'needs_review' end,
        error_code=case when expired.phase='claimed' then null else 'WORKER_LEASE_EXPIRED' end,
        lease_owner=null,lease_token=null,lease_expires_at=null,heartbeat_at=null,updated_at=now()
      from expired where queue.generation_id=expired.generation_id
      returning queue.generation_id,queue.queue_status
    )
    select recovered.generation_id,recovered.queue_status from recovered;
end
$$;

revoke all on function public.enqueue_generation_job(uuid,uuid,text,jsonb) from public, anon, authenticated;
revoke all on function public.claim_generation_job(text,integer) from public, anon, authenticated;
revoke all on function public.heartbeat_generation_job(uuid,uuid,integer) from public, anon, authenticated;
revoke all on function public.set_generation_job_phase(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.finish_generation_job(uuid,uuid,jsonb) from public, anon, authenticated;
revoke all on function public.fail_generation_job(uuid,uuid,text,boolean) from public, anon, authenticated;
revoke all on function public.recover_expired_generation_jobs(integer) from public, anon, authenticated;
grant execute on function public.enqueue_generation_job(uuid,uuid,text,jsonb) to service_role;
grant execute on function public.claim_generation_job(text,integer) to service_role;
grant execute on function public.heartbeat_generation_job(uuid,uuid,integer) to service_role;
grant execute on function public.set_generation_job_phase(uuid,uuid,text) to service_role;
grant execute on function public.finish_generation_job(uuid,uuid,jsonb) to service_role;
grant execute on function public.fail_generation_job(uuid,uuid,text,boolean) to service_role;
grant execute on function public.recover_expired_generation_jobs(integer) to service_role;

commit;
