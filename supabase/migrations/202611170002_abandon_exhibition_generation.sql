begin;

alter table public.generation_jobs add column if not exists abandoned_at timestamptz;

-- Serialize abandonment against reservation, and preserve a tombstone even
-- when the original HTTP request has not yet reserved its generation ID.
create function public.abandon_exhibition_generation(p_generation_id uuid, p_owner_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare job public.generation_jobs%rowtype;
begin
  if p_generation_id is null or p_owner_id is null then
    raise exception 'Invalid generation identity';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(736328119201::bigint);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_generation_id::text, 0));
  select * into job from public.generation_jobs where generation_id=p_generation_id for update;
  if found then
    if job.owner_id <> p_owner_id then raise exception 'Generation owner mismatch'; end if;
    if job.abandoned_at is null then
      update public.generation_jobs set abandoned_at=clock_timestamp(),
        exhibition_release=jsonb_build_object('reason','visitor_abandoned','released_at',clock_timestamp())
        where generation_id=p_generation_id and owner_id=p_owner_id;
    end if;
  else
    insert into public.generation_jobs(generation_id,owner_id,planner_mode,status,abandoned_at,exhibition_release)
      values(p_generation_id,p_owner_id,'direct','running',clock_timestamp(),
        jsonb_build_object('reason','visitor_abandoned','released_at',clock_timestamp()));
  end if;
  return 'abandoned';
end;
$$;
revoke all on function public.abandon_exhibition_generation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.abandon_exhibition_generation(uuid,uuid) to service_role;

-- Refuse writes that arrive after the abandoned marker. The shared per-ID
-- transaction lock orders writes against the abandonment transaction.
create function public.guard_abandoned_generation_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare generation uuid; is_abandoned boolean;
begin
  if tg_table_schema = 'storage' then
    if new.bucket_id <> 'space-images' or split_part(new.name,'/',3) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      return new;
    end if;
    generation := split_part(new.name,'/',3)::uuid;
  else
    generation := new.id;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(generation::text, 0));
  select abandoned_at is not null into is_abandoned from public.generation_jobs where generation_id=generation;
  if is_abandoned then raise exception 'Generation was abandoned'; end if;
  return new;
end;
$$;
revoke all on function public.guard_abandoned_generation_write() from public,anon,authenticated;
create trigger guard_abandoned_history before insert or update on public.space_generations
  for each row execute function public.guard_abandoned_generation_write();
create trigger guard_abandoned_storage before insert or update on storage.objects
  for each row execute function public.guard_abandoned_generation_write();

create function public.is_generation_abandoned(p_generation_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.generation_jobs
    where generation_id=p_generation_id and abandoned_at is not null);
$$;
revoke all on function public.is_generation_abandoned(uuid) from public,anon;
grant execute on function public.is_generation_abandoned(uuid) to authenticated;
create policy hide_abandoned_history on public.space_generations as restrictive
  for select to authenticated using (not public.is_generation_abandoned(id));

commit;
