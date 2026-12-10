alter table public.infinite_room_host_slots add column series_id uuid;
create index infinite_host_slots_series_idx on public.infinite_room_host_slots(session_id, user_id, series_id) where series_id is not null;

create function public.create_infinite_host_series(p_session_id uuid, p_slots jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  new_series uuid := gen_random_uuid();
  slot record;
begin
  if actor is null then raise insufficient_privilege; end if;
  if not coalesce(public.is_infinite_session(p_session_id), false) then raise exception 'Infinite room required'; end if;
  if jsonb_typeof(p_slots) is distinct from 'array' then raise exception 'Invalid hosting series'; end if;
  if jsonb_array_length(p_slots) <> 7 then raise exception 'A hosting series needs seven slots'; end if;
  for slot in select * from jsonb_to_recordset(p_slots) as s(starts_at timestamptz, ends_at timestamptz) loop
    if slot.starts_at is null or slot.ends_at is null or slot.ends_at <= now()
      or slot.ends_at <= slot.starts_at or slot.ends_at > slot.starts_at + interval '20 hours'
      or slot.starts_at > now() + interval '21 days' then raise exception 'Invalid hosting window'; end if;
    if exists (select 1 from public.session_bookings b where b.session_id = p_session_id
      and b.user_id = actor and b.booking_role = 'host' and b.booked_start_time = slot.starts_at) then
      raise exception 'A hosting slot already exists at that time' using errcode = '23505';
    end if;
    insert into public.infinite_room_host_slots(session_id,user_id,starts_at,ends_at,series_id)
    values(p_session_id,actor,slot.starts_at,slot.ends_at,new_series);
  end loop;
end;
$$;
revoke execute on function public.create_infinite_host_series(uuid,jsonb) from public;
grant execute on function public.create_infinite_host_series(uuid,jsonb) to authenticated;

create function public.remove_infinite_host_series(p_session_id uuid, p_series_id uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare removed integer;
begin
  delete from public.infinite_room_host_slots where session_id = p_session_id
    and user_id = auth.uid() and series_id = p_series_id;
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke execute on function public.remove_infinite_host_series(uuid,uuid) from public;
grant execute on function public.remove_infinite_host_series(uuid,uuid) to authenticated;
