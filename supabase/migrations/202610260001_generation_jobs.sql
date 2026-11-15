begin;

create table public.generation_jobs (
  generation_id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  history_version_id uuid unique references public.space_generations(id) on delete set null,
  planner_mode text not null check (planner_mode in ('legacy', 'agent')),
  status text not null default 'running'
    check (status in ('running', 'image_generated', 'save_failed', 'saved', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  error_code text check (error_code is null or error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  unique (generation_id, owner_id),
  check (
    (status in ('saved', 'failed') and completed_at is not null)
    or (status not in ('saved', 'failed') and completed_at is null)
  ),
  check (
    (status in ('save_failed', 'failed') and error_code is not null)
    or (status not in ('save_failed', 'failed') and error_code is null)
  )
);

create index generation_jobs_owner_recent
  on public.generation_jobs(owner_id, created_at desc, generation_id);
create index generation_jobs_status_updated
  on public.generation_jobs(status, updated_at);

create function public.generation_jobs_guard_write()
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
      (old.status = 'running' and new.status in ('image_generated', 'failed'))
      or (old.status = 'image_generated' and new.status in ('save_failed', 'saved'))
      or (old.status = 'save_failed' and new.status in ('save_failed', 'saved'))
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
  if new.status in ('saved', 'failed') then
    new.completed_at = coalesce(new.completed_at, now());
  else
    new.completed_at = null;
  end if;
  return new;
end
$$;

create trigger generation_jobs_guard_write
before insert or update on public.generation_jobs
for each row execute function public.generation_jobs_guard_write();

create function public.generation_metadata_is_safe(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(value) = 'object'
    and not exists (
      select 1
      from jsonb_each(value) as item(key, value)
      where item.key not in (
        'mode', 'planner_source', 'skip_reason', 'provider', 'model', 'provider_request_id',
        'usage_status', 'attempt_kind', 'save_scope', 'selection_hash', 'prompt_hash',
        'requested_size', 'result_state', 'source', 'agent_run_id', 'tool_call_id',
        'tool_name', 'fallback_reason', 'budget_kind', 'validation_status',
        'tool_args_shape', 'tool_result_summary', 'material_count', 'request_count',
        'http_status', 'input_tokens', 'output_tokens', 'image_count', 'image_bytes',
        'version', 'response_status', 'prompt_length', 'issue_count', 'model_call_count',
        'tool_call_count', 'repair_count', 'plan_assignment_count', 'local_saved',
        'cloud_saved', 'refinement', 'quota_claimed'
      )
      or case jsonb_typeof(item.value)
        when 'string' then length(item.value #>> '{}') > 128
          or (item.value #>> '{}') !~ '^[a-zA-Z0-9._:-]*$'
        when 'number' then (item.value #>> '{}')::numeric < 0
          or trunc((item.value #>> '{}')::numeric) <> (item.value #>> '{}')::numeric
          or (item.value #>> '{}')::numeric > 9007199254740991
        when 'boolean' then false
        when 'null' then false
        else true
      end
    )
$$;

create table public.generation_events (
  event_id uuid primary key,
  generation_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid,
  scope text not null check (scope in ('frontend', 'backend')),
  stage text not null check (stage in (
    'selection', 'request', 'authentication', 'quota', 'planning', 'planning_model',
    'planning_fallback', 'prompt', 'image', 'response', 'frontend_result',
    'image_download', 'indexeddb', 'supabase_preflight', 'storage_upload',
    'supabase_finalize', 'history_refresh', 'persistence', 'persistence_retry',
    'generation', 'agent', 'agent_model', 'agent_tool', 'agent_validation',
    'agent_repair', 'agent_budget', 'agent_fallback'
  )),
  event_type text not null check (length(event_type) <= 128 and event_type ~ '^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$'),
  status text not null check (status in ('started', 'completed', 'failed', 'skipped')),
  duration_ms double precision check (duration_ms is null or duration_ms >= 0),
  error_code text check (error_code is null or error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  safe_metadata jsonb not null default '{}'::jsonb check (public.generation_metadata_is_safe(safe_metadata)),
  "timestamp" timestamptz not null,
  created_at timestamptz not null default now(),
  unique (event_id, generation_id, owner_id),
  foreign key (generation_id, owner_id)
    references public.generation_jobs(generation_id, owner_id) on delete cascade,
  check (
    (status = 'failed' and error_code is not null)
    or (status <> 'failed' and error_code is null)
  )
);

create index generation_events_generation_time
  on public.generation_events(generation_id, "timestamp", event_id);
create index generation_events_owner_time
  on public.generation_events(owner_id, "timestamp" desc);
create index generation_events_attempt
  on public.generation_events(generation_id, attempt_id)
  where attempt_id is not null;

alter table public.generation_jobs enable row level security;
alter table public.generation_events enable row level security;

create policy generation_jobs_owner_select on public.generation_jobs
  for select to authenticated using (owner_id = (select auth.uid()));

create policy generation_events_owner_select on public.generation_events
  for select to authenticated using (owner_id = (select auth.uid()));

revoke all on public.generation_jobs, public.generation_events from public, anon, authenticated;
grant select on public.generation_jobs, public.generation_events to authenticated;
grant select, insert, update, delete on public.generation_jobs to service_role;
grant select, insert, update, delete on public.generation_events to service_role;

revoke all on function public.generation_metadata_is_safe(jsonb) from public, anon, authenticated;
grant execute on function public.generation_metadata_is_safe(jsonb) to service_role;

commit;
