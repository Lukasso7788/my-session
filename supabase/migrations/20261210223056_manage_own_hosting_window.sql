grant update (starts_at, ends_at) on public.infinite_room_host_slots to authenticated;
create policy "Hosts edit their own slots" on public.infinite_room_host_slots
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and ends_at > starts_at and ends_at <= starts_at + interval '20 hours');

create function public.manage_own_hosting_window(
  p_room uuid, p_original_start timestamptz,
  p_new_start timestamptz default null, p_new_end timestamptz default null
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  primary_rows integer;
  extra_rows integer;
begin
  if actor is null then raise insufficient_privilege; end if;
  if (p_new_start is null) <> (p_new_end is null) then raise exception 'Both times are required'; end if;
  if p_new_start is not null and (
    p_new_end <= now() or p_new_end <= p_new_start or p_new_end > p_new_start + interval '20 hours'
  ) then raise exception 'Choose a valid hosting window of up to 20 hours'; end if;

  if p_new_start is null then
    delete from public.session_bookings
      where session_id = p_room and user_id = actor and booking_role = 'host' and booked_start_time = p_original_start;
    get diagnostics primary_rows = row_count;
    delete from public.infinite_room_host_slots
      where session_id = p_room and user_id = actor and starts_at = p_original_start;
  else
    update public.session_bookings set booked_start_time = p_new_start, booked_end_time = p_new_end
      where session_id = p_room and user_id = actor and booking_role = 'host' and booked_start_time = p_original_start;
    get diagnostics primary_rows = row_count;
    update public.infinite_room_host_slots set starts_at = p_new_start, ends_at = p_new_end
      where session_id = p_room and user_id = actor and starts_at = p_original_start;
  end if;
  get diagnostics extra_rows = row_count;
  return primary_rows + extra_rows > 0;
end;
$$;
revoke execute on function public.manage_own_hosting_window(uuid,timestamptz,timestamptz,timestamptz) from public;
grant execute on function public.manage_own_hosting_window(uuid,timestamptz,timestamptz,timestamptz) to authenticated;
