begin;

do $$
begin
  if not exists(select 1 from pg_catalog.pg_class where oid='realtime.messages'::regclass and relrowsecurity) then
    raise exception 'Realtime message row-level security must be enabled';
  end if;
end $$;

create schema exhibition_realtime;
grant usage on schema exhibition_realtime to anon,authenticated;

-- Only the authenticated display endpoint gives out a topic for a live pair.
-- The topic grants receive access to notifications for that pair only.
create function exhibition_realtime.can_receive_display_broadcast(p_topic text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exhibition_remote_session s
    where s.id and s.display_expires_at>now()
      and p_topic='spaceee-display-guardian-v2-' || s.display_hash
  );
$$;
revoke all on function exhibition_realtime.can_receive_display_broadcast(text) from public;
grant execute on function exhibition_realtime.can_receive_display_broadcast(text) to anon,authenticated;

create policy spaceee_display_broadcast_receive on realtime.messages
  for select to anon,authenticated
  using (extension='broadcast' and topic=(select realtime.topic())
    and exhibition_realtime.can_receive_display_broadcast(topic));

-- Restrictive policies keep an unrelated permissive project policy from
-- widening access to Spaceee's fallback namespace. Other topics are untouched.
create policy spaceee_display_broadcast_read_scope on realtime.messages as restrictive
  for select to anon,authenticated
  using (topic not like 'spaceee-display-guardian-v2-%'
    or (extension='broadcast' and topic=(select realtime.topic())
      and exhibition_realtime.can_receive_display_broadcast(topic)));

create policy spaceee_display_broadcast_server_write on realtime.messages as restrictive
  for insert to anon,authenticated
  with check (topic not like 'spaceee-display-guardian-v2-%');

commit;
