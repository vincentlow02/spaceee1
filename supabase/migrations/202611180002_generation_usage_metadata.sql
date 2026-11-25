begin;

-- Extend the existing validator with the observed provider region and image usage.
create or replace function public.generation_metadata_is_safe(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'object' then not exists (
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
        'cloud_saved', 'refinement', 'quota_claimed',
        'prompt_version', 'material_prompt_version', 'generation_strategy_version',
        'reasoning_tokens', 'base_image_path', 'base_image_sha256', 'space_type',
        'provider_region', 'reported_image_count', 'input_hash', 'configuration_hash'
      )
      or case
        when item.key = 'base_image_path' then jsonb_typeof(item.value) <> 'string' or (item.value #>> '{}') !~ '^/images/space-bases/[a-zA-Z0-9._-]+$'
        when item.key in ('base_image_sha256', 'input_hash', 'configuration_hash')
          then jsonb_typeof(item.value) <> 'string' or (item.value #>> '{}') !~ '^[a-f0-9]{64}$'
        when item.key = 'space_type' then jsonb_typeof(item.value) <> 'string' or (item.value #>> '{}') !~ '^[a-z0-9-]+$'
        when item.key in ('prompt_version', 'material_prompt_version', 'generation_strategy_version', 'provider_region') then jsonb_typeof(item.value) <> 'string' or length(item.value #>> '{}') > 128 or (item.value #>> '{}') !~ '^[a-zA-Z0-9._:-]+$'
        when item.key in ('reasoning_tokens', 'reported_image_count') then case when jsonb_typeof(item.value) <> 'number' then true else (item.value #>> '{}')::numeric < 0 or trunc((item.value #>> '{}')::numeric) <> (item.value #>> '{}')::numeric or (item.value #>> '{}')::numeric > 9007199254740991 end
        else case jsonb_typeof(item.value)
        when 'string' then length(item.value #>> '{}') > 128
          or (item.value #>> '{}') !~ '^[a-zA-Z0-9._:-]*$'
        when 'number' then (item.value #>> '{}')::numeric < 0
          or trunc((item.value #>> '{}')::numeric) <> (item.value #>> '{}')::numeric
          or (item.value #>> '{}')::numeric > 9007199254740991
        when 'boolean' then false
        when 'null' then false
        else true
      end end
    ) else false end
$$;

commit;
