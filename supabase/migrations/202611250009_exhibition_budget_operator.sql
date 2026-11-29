begin;

create or replace function public.capture_dashboard_runtime() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.mode is distinct from old.mode then
    insert into public.exhibition_dashboard_events(owner_id,category,event_type,payload)
      values(new.owner_id,'admin','runtime_mode_changed',jsonb_build_object('mode',new.mode,'previousMode',old.mode));
  end if;
  if new.controller_hash is distinct from old.controller_hash then
    insert into public.exhibition_dashboard_events(owner_id,category,event_type)
      values(new.owner_id,'admin',case when new.controller_hash is null then 'controller_revoked' else 'controller_authorized' end);
  end if;
  -- The operator function writes a required audit event in its own transaction.
  if current_setting('spaceee.budget_operator_update',true) is distinct from 'on'
    and (new.daily_limit_micros,new.exhibition_limit_micros) is distinct from (old.daily_limit_micros,old.exhibition_limit_micros) then
    insert into public.exhibition_dashboard_events(owner_id,category,event_type,payload)
      values(new.owner_id,'admin','budget_limits_changed',jsonb_build_object('dailyLimitMicros',new.daily_limit_micros,'exhibitionLimitMicros',new.exhibition_limit_micros));
  end if;
  return null;
exception when others then
  raise log 'Spaceee dashboard runtime observation failed (%)',sqlstate;
  return null;
end $$;

create function public.update_guarded_exhibition_budget(
  p_owner uuid,p_expected_updated_at timestamptz,p_daily bigint,p_total bigint,p_approval_reference text
) returns text language plpgsql security invoker set search_path=''
as $$
declare settings public.exhibition_runtime%rowtype;
declare previous_budget_flag text := current_setting('spaceee.budget_operator_update',true);
begin
  if p_owner is null or p_expected_updated_at is null
    or p_daily is null or p_daily not between 0 and 9007199254740991
    or p_total is null or p_total not between 0 and 9007199254740991
    or p_approval_reference is null or p_approval_reference !~ '^[A-Za-z0-9_-]{8,128}$' then
    return 'invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  select * into settings from public.exhibition_runtime where id and owner_id=p_owner for update;
  if not found or settings.updated_at is distinct from p_expected_updated_at then return 'stale'; end if;
  if settings.mode not in ('paused','stopped') then return 'pause_required'; end if;
  if settings.starts_at is null or settings.ends_at is null or settings.attempt_cost_micros is null
    or settings.daily_limit_micros is null or settings.exhibition_limit_micros is null then return 'unconfigured'; end if;
  if (settings.daily_limit_micros,settings.exhibition_limit_micros)=(p_daily,p_total) then return 'unchanged'; end if;

  perform pg_catalog.set_config('spaceee.budget_operator_update','on',true);
  update public.exhibition_runtime set daily_limit_micros=p_daily,exhibition_limit_micros=p_total,
    updated_at=clock_timestamp() where id;
  insert into public.exhibition_dashboard_events(owner_id,category,event_type,payload)
    values(p_owner,'admin','budget_limits_changed',jsonb_build_object(
      'dailyLimitMicros',p_daily,'exhibitionLimitMicros',p_total,
      'previousDailyLimitMicros',settings.daily_limit_micros,'previousExhibitionLimitMicros',settings.exhibition_limit_micros,
      'reference',p_approval_reference,'operator',current_user));
  perform pg_catalog.set_config('spaceee.budget_operator_update',coalesce(previous_budget_flag,''),true);
  return 'updated';
end $$;

revoke all on function public.update_guarded_exhibition_budget(uuid,timestamptz,bigint,bigint,text)
  from public,anon,authenticated,service_role;

commit;
