begin;

create table public.exhibition_previews (
  generation_id uuid primary key,
  owner_id uuid not null,
  session_id uuid not null,
  provider_url text not null check (length(provider_url) between 1 and 8192),
  space_type text not null check (space_type in ('living-room','personal-lounge','tea-room','bedroom','bathroom','studio')),
  material_ids text[] not null check (cardinality(material_ids) = 3),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  foreign key (generation_id, owner_id) references public.generation_jobs(generation_id, owner_id) on delete cascade
);
create index exhibition_previews_session_recent on public.exhibition_previews(session_id, created_at desc);
alter table public.exhibition_previews enable row level security;
revoke all on public.exhibition_previews from public, anon, authenticated;
grant select on public.exhibition_previews to service_role;

-- Only the provider-return path can publish an asset and release the paid-call
-- reservation. Status and preview are committed together, without a History row.
create function public.publish_exhibition_preview(
  p_session_id uuid, p_owner_id uuid, p_generation_id uuid, p_provider_url text,
  p_space_type text, p_material_ids text[]
) returns table(preview_expires_at timestamptz, display_hash text, revision bigint)
language plpgsql security definer set search_path = '' as $$
declare
  job public.generation_jobs%rowtype;
  session_row public.exhibition_remote_session%rowtype;
  preview_row public.exhibition_previews%rowtype;
begin
  select * into session_row from public.exhibition_remote_session s
    where s.id and s.session_id=p_session_id and s.owner_id=p_owner_id for share;
  if not found then raise exception 'Exhibition session changed'; end if;

  select * into job from public.generation_jobs j
    where j.generation_id=p_generation_id and j.owner_id=p_owner_id for update;
  if not found or job.abandoned_at is not null or job.planner_mode <> 'direct' then
    raise exception 'Generation cannot publish a preview';
  end if;

  select * into preview_row from public.exhibition_previews p where p.generation_id=p_generation_id;
  if found then
    if preview_row.session_id<>p_session_id or preview_row.provider_url<>p_provider_url
        or preview_row.space_type<>p_space_type or preview_row.material_ids<>p_material_ids then
      raise exception 'Preview identity mismatch';
    end if;
  else
    if job.status <> 'running' or job.exhibition_release is not null then
      raise exception 'Generation is not reserved';
    end if;
    delete from public.exhibition_previews p where p.expires_at <= clock_timestamp();
    insert into public.exhibition_previews(generation_id,owner_id,session_id,provider_url,space_type,material_ids,expires_at)
      values(p_generation_id,p_owner_id,p_session_id,p_provider_url,p_space_type,p_material_ids,clock_timestamp()+interval '20 minutes')
      returning * into preview_row;
    update public.generation_jobs j set status='image_generated',
      exhibition_release=jsonb_build_object('reason','preview_ready','released_at',clock_timestamp())
      where j.generation_id=p_generation_id;
  end if;
  return query select preview_row.expires_at, session_row.display_hash, session_row.revision;
end;
$$;
revoke all on function public.publish_exhibition_preview(uuid,uuid,uuid,text,text,text[]) from public,anon,authenticated;
grant execute on function public.publish_exhibition_preview(uuid,uuid,uuid,text,text,text[]) to service_role;

commit;
