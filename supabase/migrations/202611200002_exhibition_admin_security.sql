begin;
create table public.exhibition_admin_security (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts between 0 and 6),
  session_hash text check (session_hash is null or session_hash ~ '^[0-9a-f]{64}$'),
  session_expires_at timestamptz
);
alter table public.exhibition_admin_security enable row level security;
revoke all on public.exhibition_admin_security from public, anon, authenticated;
grant select, insert, update, delete on public.exhibition_admin_security to service_role;

create function public.reserve_exhibition_admin_attempt(p_owner_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.exhibition_admin_security(owner_id, window_started_at, attempts)
  values (p_owner_id, now(), 1)
  on conflict (owner_id) do update set
    window_started_at = case when public.exhibition_admin_security.window_started_at <= now() - interval '15 minutes' then now() else public.exhibition_admin_security.window_started_at end,
    attempts = case when public.exhibition_admin_security.window_started_at <= now() - interval '15 minutes' then 1 else least(public.exhibition_admin_security.attempts + 1, 6) end
  returning attempts into n;
  return n <= 5;
end;
$$;
revoke all on function public.reserve_exhibition_admin_attempt(uuid) from public, anon, authenticated;
grant execute on function public.reserve_exhibition_admin_attempt(uuid) to service_role;
commit;
