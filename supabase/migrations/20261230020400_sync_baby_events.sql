create or replace function public.sync_baby_events(p_baby_id uuid, p_known jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  -- The caller's RLS policies and one statement snapshot cover both the
  -- access check and the delta. No visible baby produces a scalar SQL NULL.
  with visible_versions as materialized (
    select e.id, e.xmin::text as version
    from public.events e
    where e.baby_id = p_baby_id
  ), changed as (
    select e.id, e.user_id, e.baby_id, e.event_type, e.occurred_at, e.ended_at,
      e.amount_ml, e.feeding_method, e.breast_left_minutes, e.breast_right_minutes,
      e.diaper_type, e.poop_amount, e.poop_color, e.medicine_name, e.medicine_dose,
      e.medicine_next_at, e.temperature_c, e.temperature_location, e.meal_stage,
      e.meal_toppings, e.meal_name, e.meal_amount_g, e.meal_reaction, e.note,
      e.created_at, v.version
    from visible_versions v
    join public.events e on e.id = v.id
    where v.version is distinct from (p_known ->> v.id::text)
  )
  select jsonb_build_object(
    'changed', delta.rows,
    'versions', delta.versions,
    'deleted', (
      select coalesce(jsonb_agg(known.id), '[]'::jsonb)
      from jsonb_object_keys(p_known) as known(id)
      where not exists (select 1 from visible_versions v where v.id::text = known.id)
    )
  )
  from public.babies b
  cross join (
    select coalesce(jsonb_agg(to_jsonb(c) - 'version'), '[]'::jsonb) as rows,
      coalesce(jsonb_object_agg(c.id::text, c.version), '{}'::jsonb) as versions
    from changed c
  ) delta
  where b.id = p_baby_id;
$$;

revoke all on function public.sync_baby_events(uuid, jsonb) from public, anon, service_role;
grant execute on function public.sync_baby_events(uuid, jsonb) to authenticated;
