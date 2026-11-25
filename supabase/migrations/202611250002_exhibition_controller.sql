begin;

alter table public.exhibition_runtime add column controller_hash text check (controller_hash ~ '^[a-f0-9]{64}$');
alter table public.exhibition_runtime add column controller_expires_at timestamptz;

create function public.exhibition_controller_authorized(p_owner uuid,p_hash text) returns boolean
language sql volatile security definer set search_path = '' as $$
  select exists(select 1 from public.exhibition_runtime
    where id and owner_id=p_owner and controller_hash=p_hash and controller_expires_at>clock_timestamp());
$$;

create function public.manage_exhibition_device(p_owner uuid,p_action text,p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not exists(select 1 from public.exhibition_runtime where id and owner_id=p_owner) then return false; end if;
  if p_action='authorize_controller' and p_hash ~ '^[a-f0-9]{64}$' then
    update public.exhibition_runtime set controller_hash=p_hash,controller_expires_at=clock_timestamp()+interval '7 days' where id;
  elsif p_action='revoke_controller' then
    update public.exhibition_runtime set controller_hash=null,controller_expires_at=null where id;
  elsif p_action='revoke_display' then
    perform pg_catalog.set_config('spaceee.guardian_state','on',true);
    update public.exhibition_remote_session set display_hash=null,display_expires_at=null,
      pairing_expires_at=clock_timestamp(),revision=revision+1 where id and owner_id=p_owner
      and (display_hash is not null or pairing_expires_at>clock_timestamp());
  else return false;
  end if;
  return true;
end;
$$;

create function public.apply_controlled_exhibition_state(
  p_owner uuid,p_hash text,p_session uuid,p_revision bigint,p_experience uuid,p_state jsonb,p_end boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not public.exhibition_controller_authorized(p_owner,p_hash) then
    return jsonb_build_object('status','unauthorized');
  end if;
  return public.apply_exhibition_experience_state(p_owner,p_session,p_revision,p_experience,p_state,p_end);
end;
$$;

create function public.expire_controlled_exhibition_state(p_owner uuid,p_hash text,p_session uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  if not public.exhibition_controller_authorized(p_owner,p_hash) then return false; end if;
  return public.expire_exhibition_experience(p_owner,p_session);
end;
$$;

revoke execute on function public.apply_exhibition_experience_state(uuid,uuid,bigint,uuid,jsonb,boolean) from service_role;
revoke all on function public.exhibition_controller_authorized(uuid,text),public.manage_exhibition_device(uuid,text,text),
  public.apply_controlled_exhibition_state(uuid,text,uuid,bigint,uuid,jsonb,boolean),
  public.expire_controlled_exhibition_state(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.exhibition_controller_authorized(uuid,text),public.manage_exhibition_device(uuid,text,text),
  public.apply_controlled_exhibition_state(uuid,text,uuid,bigint,uuid,jsonb,boolean),
  public.expire_controlled_exhibition_state(uuid,text,uuid) to service_role;

commit;
