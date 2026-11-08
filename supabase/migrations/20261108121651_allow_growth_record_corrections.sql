alter table public.growth_records
  add constraint growth_records_require_measurement check (
    (weight_kg is not null or height_cm is not null or head_cm is not null)
    and (weight_kg is null or weight_kg between 0.1 and 999.9)
    and (height_cm is null or height_cm between 0.1 and 999.9)
    and (head_cm is null or head_cm between 0.1 and 999.9)
  ) not valid;

revoke update on public.growth_records from public, anon, authenticated;
grant update (measured_at, weight_kg, height_cm, head_cm, note)
on public.growth_records to authenticated;

create policy "growth_records_update_accessible_baby"
on public.growth_records for update
to authenticated
using (exists (select 1 from public.babies where id = growth_records.baby_id))
with check (exists (select 1 from public.babies where id = growth_records.baby_id));
