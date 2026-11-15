begin;

create table public.space_generation_budget_policy (
  singleton boolean primary key default true check (singleton),
  global_daily_limit integer check (global_daily_limit is null or global_daily_limit >= 0),
  per_user_daily_limit integer check (per_user_daily_limit is null or per_user_daily_limit >= 0)
);

insert into public.space_generation_budget_policy(
  singleton,global_daily_limit,per_user_daily_limit
) values (true,100,10);

create table public.space_generation_budget_exemptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null check (length(reason) between 1 and 200),
  added_at timestamptz not null default now()
);

create table public.space_generation_budget_usage (
  bucket text primary key,
  window_start date not null,
  count integer not null check (count >= 0)
);

alter table public.space_generation_budget_policy enable row level security;
alter table public.space_generation_budget_exemptions enable row level security;
alter table public.space_generation_budget_usage enable row level security;
revoke all on public.space_generation_budget_policy,
  public.space_generation_budget_exemptions,
  public.space_generation_budget_usage from public, anon, authenticated;
grant select, update on public.space_generation_budget_policy to service_role;
grant select, insert, update, delete on public.space_generation_budget_exemptions to service_role;
grant select, insert, update, delete on public.space_generation_budget_usage to service_role;

create function public.claim_space_generation_budget(p_owner_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  budget_policy public.space_generation_budget_policy;
  global_count integer;
  user_count integer;
  current_window date := pg_catalog.timezone('UTC',pg_catalog.now())::date;
begin
  if p_owner_id is null
    or (auth.uid() is distinct from p_owner_id and auth.role() is distinct from 'service_role') then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('space-generation-budget-v1',0)
  );

  select * into budget_policy
  from public.space_generation_budget_policy
  where singleton = true;
  if not found then raise exception 'Generation budget policy is unavailable'; end if;

  if exists (
    select 1 from public.space_generation_budget_exemptions exemption
    where exemption.user_id = p_owner_id
  ) then
    return true;
  end if;

  select usage.count into global_count
  from public.space_generation_budget_usage usage
  where usage.bucket = 'global' and usage.window_start = current_window;
  global_count := coalesce(global_count,0);

  select usage.count into user_count
  from public.space_generation_budget_usage usage
  where usage.bucket = 'user:' || p_owner_id::text
    and usage.window_start = current_window;
  user_count := coalesce(user_count,0);

  if (budget_policy.global_daily_limit is not null and global_count >= budget_policy.global_daily_limit)
    or (budget_policy.per_user_daily_limit is not null and user_count >= budget_policy.per_user_daily_limit) then
    return false;
  end if;

  insert into public.space_generation_budget_usage(bucket,window_start,count)
    values ('global',current_window,1)
    on conflict(bucket) do update set
      count=case when public.space_generation_budget_usage.window_start=current_window
        then public.space_generation_budget_usage.count+1 else 1 end,
      window_start=current_window;
  insert into public.space_generation_budget_usage(bucket,window_start,count)
    values ('user:' || p_owner_id::text,current_window,1)
    on conflict(bucket) do update set
      count=case when public.space_generation_budget_usage.window_start=current_window
        then public.space_generation_budget_usage.count+1 else 1 end,
      window_start=current_window;

  return true;
end
$$;

create or replace function public.claim_space_generation() returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return false; end if;
  return public.claim_space_generation_budget(auth.uid());
end
$$;

alter table public.generation_jobs
  drop constraint generation_jobs_status_check,
  drop constraint generation_jobs_check,
  drop constraint generation_jobs_error_code_check;

alter table public.generation_jobs
  add constraint generation_jobs_status_check
    check (status in ('running','image_generated','save_failed','saved','failed','needs_review')),
  add constraint generation_jobs_check
    check (
      (status in ('saved','failed','needs_review') and completed_at is not null)
      or (status not in ('saved','failed','needs_review') and completed_at is null)
    ),
  add constraint generation_jobs_error_code_check
    check (
      (status in ('save_failed','failed','needs_review') and error_code is not null)
      or (status not in ('save_failed','failed','needs_review') and error_code is null)
    );

create or replace function public.generation_jobs_guard_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'running' or new.history_version_id is not null
      or new.error_code is not null or new.completed_at is not null then
      raise exception 'Generation jobs must be reserved in the running state';
    end if;
  else
    if new.generation_id <> old.generation_id
      or new.owner_id <> old.owner_id
      or new.planner_mode <> old.planner_mode
      or new.created_at <> old.created_at then
      raise exception 'Generation job identity is immutable';
    end if;

    if old.history_version_id is not null and new.history_version_id is not null
      and new.history_version_id <> old.history_version_id then
      raise exception 'History version link is immutable';
    end if;
    if new.status <> old.status and not (
      (old.status = 'running' and new.status in ('image_generated','failed','needs_review'))
      or (old.status = 'image_generated' and new.status in ('save_failed','saved'))
      or (old.status = 'save_failed' and new.status in ('save_failed','saved'))
    ) then
      raise exception 'Invalid generation job status transition';
    end if;
    new.updated_at = now();
  end if;

  if new.history_version_id is not null and not exists (
    select 1
    from public.space_generations version
    join public.spaces space on space.id = version.space_id
    where version.id = new.history_version_id and space.owner_id = new.owner_id
  ) then
    raise exception 'History version must belong to the generation owner';
  end if;
  if tg_op = 'INSERT' then new.updated_at = coalesce(new.updated_at, now()); end if;
  if new.status in ('saved','failed','needs_review') then
    new.completed_at = coalesce(new.completed_at, now());
  else
    new.completed_at = null;
  end if;
  return new;
end
$$;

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

  if not public.claim_space_generation_budget(p_owner_id) then
    update public.generation_jobs
      set status='failed',error_code='QUOTA_LIMIT_REACHED'
      where generation_id=p_generation_id and status='running';
    return query select false,'quota_denied'::text,false;
    return;
  end if;

  insert into public.generation_job_queue(
    generation_id,owner_id,planner_mode,request_ciphertext
  ) values (p_generation_id,p_owner_id,p_planner_mode,p_request_ciphertext);
  return query select true,'queued'::text,true;
end
$$;

revoke all on function public.claim_space_generation_budget(uuid) from public, anon, authenticated;
grant execute on function public.claim_space_generation_budget(uuid) to service_role;
revoke all on function public.claim_space_generation() from public, anon;
grant execute on function public.claim_space_generation() to authenticated;
revoke all on function public.enqueue_generation_job(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_generation_job(uuid,uuid,text,jsonb) to service_role;

commit;
