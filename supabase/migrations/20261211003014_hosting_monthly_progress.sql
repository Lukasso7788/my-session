create or replace function hosting_private.list_applications() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  month_edge timestamptz := date_trunc('month', now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv';
  previous_edge timestamptz := (date_trunc('month', now() at time zone 'Europe/Kyiv') - interval '1 month') at time zone 'Europe/Kyiv';
begin
  if auth.uid() is null or not public.is_app_admin() then raise insufficient_privilege; end if;
  return (
    with active_hosts as (
      select user_id from hosting_private.applications where status = 'approved'
    ), windows as (
      select s.id as session_id, s.host_id as user_id, s.start_time as starts_at,
             s.start_time + make_interval(mins => s.duration_minutes) as ends_at
      from public.sessions s join active_hosts a on a.user_id = s.host_id
      where coalesce(s.session_format_type, 'group') = 'group'
        and coalesce(s.description, '') not like 'one-on-one:%'
        and s.duration_minutes > 0 and s.start_time < now()
        and s.start_time + make_interval(mins => s.duration_minutes) > previous_edge
      union all
      select b.session_id, b.user_id, b.booked_start_time, b.booked_end_time
      from public.session_bookings b join active_hosts a using (user_id)
      where b.booking_role = 'host' and public.is_infinite_session(b.session_id)
        and b.booked_start_time < now() and b.booked_end_time > previous_edge
      union all
      select s.session_id, s.user_id, s.starts_at, s.ends_at
      from public.infinite_room_host_slots s join active_hosts a using (user_id)
      where s.starts_at < now() and s.ends_at > previous_edge
    ), intersections as (
      select w.user_id,
        greatest(w.starts_at,h.joined_at,previous_edge) as starts_at,
        least(w.ends_at,coalesce(h.left_at,h.last_seen_at,h.joined_at),now()) as ends_at
      from windows w join public.attendance_visit_history h
        on h.session_id=w.session_id and h.user_id=w.user_id
      where h.joined_at < w.ends_at and coalesce(h.left_at,h.last_seen_at,h.joined_at) > previous_edge
    ), merged as (
      select user_id, range_agg(tstzrange(starts_at,ends_at)) as periods
      from intersections where ends_at>starts_at group by user_id
    ), totals as (
      select m.user_id,
        sum(extract(epoch from greatest(upper(span)-greatest(lower(span),month_edge),interval '0')))::integer as current_seconds,
        sum(extract(epoch from greatest(least(upper(span),month_edge)-lower(span),interval '0')))::integer as previous_seconds
      from merged m cross join lateral unnest(m.periods) as window_part(span)
      group by m.user_id
    )
    select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object(
      'name',p.full_name,
      'hosting_seconds_this_month',coalesce(t.current_seconds,0),
      'hosting_seconds_last_month',coalesce(t.previous_seconds,0)
    ) order by a.submitted_at desc), '[]'::jsonb)
    from hosting_private.applications a
    left join public.profiles p on p.id=a.user_id
    left join totals t on t.user_id=a.user_id
  );
end;
$$;
