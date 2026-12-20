create schema if not exists infant_time_private;

create policy "caregivers_receive_baby_event_changes"
on realtime.messages for select
to authenticated
using (
  extension = 'broadcast'
  and exists (
    select 1 from public.babies
    where id = substring(
      (select realtime.topic()) from '^baby-events:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
    )::uuid
  )
);

create function infant_time_private.notify_baby_event_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.baby_id is distinct from old.baby_id then
    perform realtime.send('{}'::jsonb, 'events_changed', 'baby-events:' || old.baby_id::text, true);
  end if;

  perform realtime.send(
    '{}'::jsonb,
    'events_changed',
    'baby-events:' || coalesce(new.baby_id, old.baby_id)::text,
    true
  );
  return null;
end;
$$;

revoke execute on function infant_time_private.notify_baby_event_changes() from public, anon, authenticated;

create trigger notify_baby_event_changes
after insert or update or delete on public.events
for each row execute function infant_time_private.notify_baby_event_changes();
