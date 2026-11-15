begin;

create table public.spaces (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  description text not null default '' check (length(description) <= 1000),
  selected_materials jsonb not null check (jsonb_typeof(selected_materials) = 'array' and jsonb_array_length(selected_materials) = 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index spaces_owner_updated on public.spaces(owner_id, updated_at desc, id);

create table public.space_generations (
  id uuid primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  generation_index integer not null check (generation_index between 1 and 1000),
  storage_path text not null unique,
  snapshot jsonb not null,
  spatial_plan jsonb,
  refinement_instruction text not null default '' check (length(refinement_instruction) <= 1000),
  created_at timestamptz not null default now(),
  unique(space_id, generation_index)
);
create index generations_space on public.space_generations(space_id, generation_index);

-- Publishing pins exactly one generation. Later refinements stay private.
create table public.shared_spaces (
  space_id uuid primary key references public.spaces(id) on delete cascade,
  generation_id uuid not null references public.space_generations(id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  description text not null default '',
  selected_materials jsonb not null,
  published_at timestamptz not null default now()
);
create index shared_spaces_recent on public.shared_spaces(published_at desc, space_id);
alter table public.spaces enable row level security;
alter table public.space_generations enable row level security;
alter table public.shared_spaces enable row level security;
create policy spaces_owner on public.spaces for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy versions_owner on public.space_generations for all to authenticated
  using (exists(select 1 from public.spaces s where s.id = space_id and s.owner_id = (select auth.uid())))
  with check (exists(select 1 from public.spaces s where s.id = space_id and s.owner_id = (select auth.uid()))
    and storage_path = auth.uid()::text || '/' || space_id::text || '/' || id::text);
create policy shared_read on public.shared_spaces for select to anon, authenticated using (true);
-- Mutations are through the atomic publish RPC only.
grant select, insert, update, delete on public.spaces, public.space_generations to authenticated;
grant select on public.shared_spaces to anon, authenticated;
revoke insert, update, delete on public.shared_spaces from anon, authenticated;

create function public.publish_space(target uuid, version_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.spaces; g public.space_generations;
begin
  select * into s from public.spaces where id = target and owner_id = auth.uid() for update;
  if not found then raise exception 'Not found'; end if;
  if version_id is null then delete from public.shared_spaces where space_id = target; return; end if;
  select * into g from public.space_generations where id = version_id and space_id = target;
  if not found then raise exception 'Not found'; end if;
  insert into public.shared_spaces(space_id, generation_id, title, description, selected_materials)
    values(s.id, g.id, s.title, s.description, s.selected_materials)
    on conflict(space_id) do update set generation_id=excluded.generation_id, title=excluded.title,
      description=excluded.description, selected_materials=excluded.selected_materials, published_at=now();
end $$;
revoke all on function public.publish_space(uuid,uuid) from public;
grant execute on function public.publish_space(uuid,uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('space-images','space-images',false,20971520,array['image/png','image/jpeg','image/webp'])
  on conflict(id) do nothing;
create policy space_image_owner_read on storage.objects for select to authenticated
  using(bucket_id='space-images' and (storage.foldername(name))[1]=auth.uid()::text);
create policy space_image_owner_insert on storage.objects for insert to authenticated
  with check(bucket_id='space-images' and (storage.foldername(name))[1]=auth.uid()::text
    and exists(select 1 from public.spaces s where s.id::text=(storage.foldername(name))[2] and s.owner_id=auth.uid()));
create policy space_image_owner_delete on storage.objects for delete to authenticated
  using(bucket_id='space-images' and (storage.foldername(name))[1]=auth.uid()::text);

-- Public readers see only a published version, never the parent's private history.
create function public.published_image_path(target uuid) returns text
language sql stable security definer set search_path = '' as $$
  select g.storage_path from public.shared_spaces p
    join public.space_generations g on g.id=p.generation_id where p.space_id=target
$$;
revoke all on function public.published_image_path(uuid) from public;
grant execute on function public.published_image_path(uuid) to anon, authenticated;
create function public.is_published_image(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.shared_spaces p join public.space_generations g
    on g.id=p.generation_id where g.storage_path=path)
$$;
revoke all on function public.is_published_image(text) from public;
grant execute on function public.is_published_image(text) to anon, authenticated;
create policy published_image_read on storage.objects for select to anon, authenticated
  using(bucket_id='space-images' and storage.allow_only_operation('object.get_authenticated') and public.is_published_image(name));

-- Durable, atomic caps: per identity and a project-wide budget, including retries.
create table public.space_generation_budget (
  bucket text primary key,
  window_start timestamptz not null,
  count integer not null
);
alter table public.space_generation_budget enable row level security;
revoke all on public.space_generation_budget from anon, authenticated;
create function public.claim_space_generation() returns boolean
language plpgsql security definer set search_path = '' as $$
declare total_count integer; user_count integer;
begin
  if auth.uid() is null then return false; end if;
  insert into public.space_generation_budget values ('global', date_trunc('day',now()), 1)
    on conflict(bucket) do update set
      count=case when space_generation_budget.window_start=date_trunc('day',now()) then space_generation_budget.count+1 else 1 end,
      window_start=date_trunc('day',now()) returning count into total_count;
  insert into public.space_generation_budget values (auth.uid()::text, date_trunc('day',now()), 1)
    on conflict(bucket) do update set
      count=case when space_generation_budget.window_start=date_trunc('day',now()) then space_generation_budget.count+1 else 1 end,
      window_start=date_trunc('day',now()) returning count into user_count;
  return total_count <= 100 and user_count <= 10;
end $$;
revoke all on function public.claim_space_generation() from public;
grant execute on function public.claim_space_generation() to authenticated;
commit;
