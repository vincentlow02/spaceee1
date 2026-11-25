begin;

-- Pairing credentials and the authoritative state are accessible only to server code.
create table public.exhibition_remote_session (
  id boolean primary key default true check (id),
  owner_id uuid not null references auth.users(id),
  session_id uuid not null,
  pairing_hash text not null check (pairing_hash ~ '^[a-f0-9]{64}$'),
  pairing_expires_at timestamptz not null,
  display_hash text check (display_hash is null or display_hash ~ '^[a-f0-9]{64}$'),
  display_expires_at timestamptz,
  state jsonb not null default '{"stage":"selection","spaceType":null,"materialIds":[],"generationStatus":"idle","generationId":null}'::jsonb,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.exhibition_remote_session enable row level security;
revoke all on public.exhibition_remote_session from public, anon, authenticated;
grant select, insert, update, delete on public.exhibition_remote_session to service_role;

commit;
