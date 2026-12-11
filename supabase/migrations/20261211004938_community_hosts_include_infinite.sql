create or replace function public.community_hosts(p_limit integer default 120)
returns table(
  user_id uuid,
  full_name text,
  avatar_url text,
  bio text,
  country_code text,
  hosted_sessions bigint,
  focus_rate numeric,
  focus_feedback_count bigint,
  last_hosted_at timestamptz,
  next_session_id uuid,
  next_session_title text,
  next_session_start timestamptz,
  attended_sessions bigint
)
language sql
stable
security definer
set search_path = ''
as $function$
  with room_windows as (
    select session_id, user_id, booked_start_time as starts_at, booked_end_time as ends_at
    from public.session_bookings where booking_role = 'host'
    union
    select session_id, user_id, starts_at, ends_at from public.infinite_room_host_slots
  ),
  public_hosting as (
    select s.host_id, s.id, s.title, s.start_time, true as counts_as_hosted
    from public.sessions s
    where s.host_id is not null and s.start_time is not null
      and coalesce(s.status, 'planned') <> 'cancelled'
      and not coalesce(s.is_hidden, false) and not coalesce(s.is_private, false)
      and not public.is_infinite_session(s.id)
    union all
    select w.user_id, s.id, s.title, w.starts_at,
      exists (
        select 1 from public.attendance_visit_history h
        where h.session_id = s.id and h.user_id = w.user_id
          and h.joined_at < w.ends_at
          and coalesce(h.left_at, h.last_seen_at, h.joined_at) > greatest(w.starts_at, h.joined_at)
      )
    from room_windows w join public.sessions s on s.id = w.session_id
    where w.ends_at > w.starts_at
      and coalesce(s.status, 'planned') <> 'cancelled'
      and not coalesce(s.is_hidden, false) and not coalesce(s.is_private, false)
      and public.is_infinite_session(s.id)
      and (w.starts_at > statement_timestamp() or w.ends_at <= statement_timestamp())
  ),
  host_stats as (
    select host_id,
      count(*) filter (where counts_as_hosted and start_time <= statement_timestamp()) as hosted_sessions,
      max(start_time) filter (where counts_as_hosted and start_time <= statement_timestamp()) as last_hosted_at
    from public_hosting group by host_id
  ),
  feedback as (
    select
      f.host_id,
      round(avg(f.rating)::numeric, 1) as focus_rate,
      count(*)::bigint as focus_feedback_count
    from public.session_feedback f
    where f.host_id is not null
      and f.user_id is distinct from f.host_id
      and f.rating is not null
      and f.rating between 0 and 100
    group by f.host_id
  )
  select
    p.id as user_id,
    coalesce(nullif(btrim(p.full_name), ''), 'MySession member') as full_name,
    p.avatar_url,
    nullif(btrim(p.bio), '') as bio,
    p.country_code,
    hs.hosted_sessions,
    feedback.focus_rate,
    coalesce(feedback.focus_feedback_count, 0::bigint) as focus_feedback_count,
    hs.last_hosted_at,
    next_session.id as next_session_id,
    next_session.title as next_session_title,
    next_session.start_time as next_session_start,
    coalesce(p.attended_sessions_count, 0)::bigint as attended_sessions
  from host_stats hs
  join public.profiles p on p.id = hs.host_id
  left join feedback on feedback.host_id = hs.host_id
  left join lateral (
    select h.id, h.title, h.start_time
    from public_hosting h
    where h.host_id = hs.host_id and h.start_time > statement_timestamp()
    order by h.start_time, h.id
    limit 1
  ) next_session on true
  where hs.hosted_sessions > 0 or next_session.id is not null
  order by (next_session.id is not null) desc, hs.hosted_sessions desc, feedback.focus_rate desc nulls last, full_name
  limit greatest(1, least(coalesce(p_limit, 120), 250));
$function$;
