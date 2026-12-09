begin;

create table public.exhibition_dashboard_events (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id),
  experience_id uuid,
  generation_id uuid,
  category text not null check (category in ('interaction','admin','system')),
  event_type text not null,
  payload jsonb not null default '{}' check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=2048),
  recorded_at timestamptz not null default clock_timestamp(),
  foreign key (experience_id,owner_id) references public.exhibition_experiences(experience_id,owner_id)
);
create index exhibition_dashboard_event_owner_time
  on public.exhibition_dashboard_events (owner_id,recorded_at desc,id desc);
create unique index exhibition_dashboard_souvenir_once
  on public.exhibition_dashboard_events(generation_id,event_type)
  where event_type in ('souvenir_opened','souvenir_save_triggered');
alter table public.exhibition_dashboard_events enable row level security;
revoke all on public.exhibition_dashboard_events from public,anon,authenticated,service_role;
grant select on public.exhibition_dashboard_events to service_role;

create table public.exhibition_dashboard_heartbeats (
  owner_id uuid not null references auth.users(id),
  session_id uuid not null,
  component text not null check(component in ('controller','display','sync','camera','model')),
  status text not null check(status in ('healthy','degraded','disconnected','unknown')),
  seen_at timestamptz not null default clock_timestamp(),
  primary key (owner_id,session_id,component)
);
alter table public.exhibition_dashboard_heartbeats enable row level security;
revoke all on public.exhibition_dashboard_heartbeats from public,anon,authenticated,service_role;
grant select on public.exhibition_dashboard_heartbeats to service_role;

create function public.record_exhibition_heartbeat(p_owner uuid,p_session uuid,p_signals jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.exhibition_remote_session where id and owner_id=p_owner and session_id=p_session) then return; end if;
  insert into public.exhibition_dashboard_heartbeats as heartbeats(owner_id,session_id,component,status)
    select p_owner,p_session,signal.key,signal.value from jsonb_each_text(p_signals) as signal
    on conflict(owner_id,session_id,component) do update set status=excluded.status,seen_at=excluded.seen_at
    where heartbeats.seen_at<=excluded.seen_at-interval '30 seconds';
end $$;
revoke all on function public.record_exhibition_heartbeat(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.record_exhibition_heartbeat(uuid,uuid,jsonb) to service_role;

create function public.capture_dashboard_health_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status is distinct from old.status then
    insert into public.exhibition_dashboard_events(owner_id,category,event_type,payload)
      values(new.owner_id,'system','component_health_changed',jsonb_build_object('component',new.component,'status',new.status,'previousStatus',old.status));
  end if;
  return null;
exception when others then
  raise log 'Spaceee dashboard health observation failed (%)',sqlstate;
  return null;
end $$;
revoke all on function public.capture_dashboard_health_change() from public,anon,authenticated,service_role;
create trigger dashboard_component_health after update of status on public.exhibition_dashboard_heartbeats
  for each row execute function public.capture_dashboard_health_change();

create function public.capture_dashboard_experience() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into public.exhibition_dashboard_events(owner_id,experience_id,category,event_type,payload,recorded_at)
      values(new.owner_id,new.experience_id,'interaction','experience_started',jsonb_build_object('stage',new.stage),new.started_at);
    if new.space_type is not null then
      insert into public.exhibition_dashboard_events(owner_id,experience_id,category,event_type,payload)
        values(new.owner_id,new.experience_id,'interaction','space_selected',jsonb_build_object('spaceType',new.space_type));
    end if;
    return null;
  end if;
  if new.space_type is distinct from old.space_type and new.space_type is not null then
    insert into public.exhibition_dashboard_events(owner_id,experience_id,category,event_type,payload)
      values(new.owner_id,new.experience_id,'interaction','space_selected',jsonb_build_object('spaceType',new.space_type));
  end if;
  if new.stage is distinct from old.stage then
    insert into public.exhibition_dashboard_events(owner_id,experience_id,generation_id,category,event_type,payload)
      values(new.owner_id,new.experience_id,new.generation_id,'interaction',
        case new.stage when 'result' then 'result_available' else 'stage_changed' end,
        jsonb_build_object('stage',new.stage,'previousStage',old.stage));
  end if;
  if new.generation_id is not null and new.generation_id is distinct from old.generation_id then
    insert into public.exhibition_dashboard_events(owner_id,experience_id,generation_id,category,event_type,payload)
      values(new.owner_id,new.experience_id,new.generation_id,'interaction','generation_requested',
        jsonb_build_object('stage',new.stage,'spaceType',new.space_type,'materialIds',new.material_ids));
  end if;
  if new.ended_at is not null and new.ended_at is distinct from old.ended_at then
    insert into public.exhibition_dashboard_events(owner_id,experience_id,generation_id,category,event_type,payload,recorded_at)
      values(new.owner_id,new.experience_id,new.generation_id,'interaction','experience_ended',jsonb_build_object('status',new.status),new.ended_at);
  end if;
  return null;
exception when others then
  raise log 'Spaceee dashboard experience observation failed (%)',sqlstate;
  return null;
end $$;

create function public.capture_dashboard_slots() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  prior jsonb; current_slots jsonb; changes jsonb;
begin
  if new.experience_id is not null and new.state->>'stage'='materials' then
    prior:=case when new.experience_id=old.experience_id then old.state else '{}'::jsonb end;
    current_slots:=new.state->'materialSlots';
    select jsonb_agg(jsonb_build_object('position',slot+1,'from',previous_id,'to',current_id) order by slot) into changes
    from (
      select slot,
        case when prior?'materialSlots' then prior#>>array['materialSlots',slot::text,'materialId'] else prior->'materialIds'->>slot end as previous_id,
        case when current_slots is not null then current_slots#>>array[slot::text,'materialId'] else new.state->'materialIds'->>slot end as current_id
      from generate_series(0,2) as slots(slot)
    ) as compared where current_id is distinct from previous_id;
    if changes is not null then
      insert into public.exhibition_dashboard_events(owner_id,experience_id,category,event_type,payload)
        values(new.owner_id,new.experience_id,'interaction','materials_changed',
          jsonb_build_object('stage','materials','spaceType',new.state->>'spaceType','materialIds',new.state->'materialIds','slotChanges',changes));
    end if;
  end if;
  if old.display_hash is not null and new.display_hash is null then
    insert into public.exhibition_dashboard_events(owner_id,experience_id,category,event_type)
      values(new.owner_id,new.experience_id,'admin','display_authorization_removed');
  elsif new.display_hash is not null and new.display_hash is distinct from old.display_hash then
    insert into public.exhibition_dashboard_events(owner_id,experience_id,category,event_type)
      values(new.owner_id,new.experience_id,'system','display_paired');
  end if;
  return null;
exception when others then
  raise log 'Spaceee dashboard installation observation failed (%)',sqlstate;
  return null;
end $$;

create function public.capture_dashboard_runtime() returns trigger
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
  if (new.daily_limit_micros,new.exhibition_limit_micros) is distinct from (old.daily_limit_micros,old.exhibition_limit_micros) then
    insert into public.exhibition_dashboard_events(owner_id,category,event_type,payload)
      values(new.owner_id,'admin','budget_limits_changed',jsonb_build_object('dailyLimitMicros',new.daily_limit_micros,'exhibitionLimitMicros',new.exhibition_limit_micros));
  end if;
  return null;
exception when others then
  raise log 'Spaceee dashboard runtime observation failed (%)',sqlstate;
  return null;
end $$;

-- The API has already verified the short-lived, artifact-scoped souvenir token.
create function public.record_exhibition_souvenir_event(p_owner uuid,p_session uuid,p_generation uuid,p_event text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_event not in ('souvenir_opened','souvenir_save_triggered') then return; end if;
  insert into public.exhibition_dashboard_events(owner_id,experience_id,generation_id,category,event_type)
    select owner_id,experience_id,generation_id,'interaction',p_event from public.exhibition_experiences
    where owner_id=p_owner and session_id=p_session and generation_id=p_generation
    on conflict do nothing;
end $$;

revoke all on function public.capture_dashboard_experience(), public.capture_dashboard_slots(), public.capture_dashboard_runtime(),
  public.record_exhibition_souvenir_event(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.record_exhibition_souvenir_event(uuid,uuid,uuid,text) to service_role;

create trigger dashboard_experience after insert or update of stage,space_type,generation_id,ended_at on public.exhibition_experiences
  for each row execute function public.capture_dashboard_experience();
create trigger dashboard_slots after update of state,experience_id,display_hash on public.exhibition_remote_session
  for each row execute function public.capture_dashboard_slots();
create trigger dashboard_runtime after update of mode,controller_hash,daily_limit_micros,exhibition_limit_micros on public.exhibition_runtime
  for each row execute function public.capture_dashboard_runtime();
commit;
