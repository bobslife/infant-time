create schema if not exists infant_time_private;

drop policy if exists "caregivers_receive_baby_event_changes" on realtime.messages;
create policy "caregivers_receive_baby_event_changes"
on realtime.messages for select
to authenticated
using (
  extension = 'broadcast'
  and exists (
    select 1
    from public.babies b
    where (select realtime.topic()) = 'baby-events:' || b.id::text
      and (
        b.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.baby_members m
          where m.baby_id = b.id
            and m.user_id = (select auth.uid())
        )
      )
  )
);

create or replace function infant_time_private.notify_baby_event_changes()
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

create or replace trigger notify_baby_event_changes
after insert or update or delete on public.events
for each row execute function infant_time_private.notify_baby_event_changes();
