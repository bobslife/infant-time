drop policy if exists "baby_members_insert_self" on public.baby_members;
revoke insert on public.baby_members from public, anon, authenticated;

create or replace function public.join_baby_by_invite_code(target_invite_code text, target_user_id uuid)
returns table (
  id uuid,
  owner_id uuid,
  name text,
  birth_date date,
  gender text,
  invite_code text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_baby public.babies%rowtype;
begin
  if current_user_id is null or target_user_id is distinct from current_user_id then
    raise exception 'invalid user';
  end if;

  select * into target_baby
  from public.babies
  where babies.invite_code = upper(trim(target_invite_code));

  if not found then
    raise exception 'baby not found';
  end if;

  insert into public.baby_members (baby_id, user_id)
  values (target_baby.id, current_user_id)
  on conflict (baby_id, user_id) do nothing;

  return query
  select target_baby.id, target_baby.owner_id, target_baby.name, target_baby.birth_date,
    target_baby.gender, target_baby.invite_code, target_baby.created_at;
end;
$$;

revoke execute on function public.join_baby_by_invite_code(text, uuid) from public, anon;
grant execute on function public.join_baby_by_invite_code(text, uuid) to authenticated;
