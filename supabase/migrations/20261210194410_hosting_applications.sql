create schema if not exists hosting_private;
grant usage on schema hosting_private to anon, authenticated, service_role;

create table hosting_private.applications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours'),
  has_camera boolean not null,
  has_microphone boolean not null,
  submitted_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected','inactive')),
  seat smallint unique check (seat between 1 and 10),
  check ((status = 'approved') = (seat is not null))
);
create table hosting_private.trial_extensions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  days integer not null check (days between 1 and 7)
);
grant select, insert, update, delete on all tables in schema hosting_private to service_role;

create function hosting_private.available_places() returns integer
language sql stable security definer set search_path = '' as $$
  select 10 - count(seat)::integer from hosting_private.applications;
$$;
create function hosting_private.apply(title text, starts_at timestamptz, ends_at timestamptz, camera boolean, microphone boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to apply'; end if;
  if starts_at <= now() then raise exception 'Choose a future slot'; end if;
  insert into hosting_private.applications(user_id,title,starts_at,ends_at,has_camera,has_microphone)
  values(auth.uid(),trim(title),starts_at,ends_at,camera,microphone);
end;
$$;
create function hosting_private.access_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'trialEndsAt', u.created_at + (21 + coalesce(e.days,0)) * interval '24 hours',
    'status', a.status,
    'pendingEndsAt', case when a.status = 'pending' then a.submitted_at + interval '24 hours' end
  )
  from auth.users u
  left join hosting_private.applications a on a.user_id = u.id
  left join hosting_private.trial_extensions e on e.user_id = u.id
  where u.id = auth.uid();
$$;
revoke execute on all functions in schema hosting_private from public;
grant execute on function hosting_private.available_places() to anon, authenticated;
grant execute on function hosting_private.apply(text,timestamptz,timestamptz,boolean,boolean), hosting_private.access_state() to authenticated;

create function public.hosting_available_places() returns integer
language sql stable set search_path = '' as $$ select hosting_private.available_places(); $$;
create function public.apply_for_hosting(title text, starts_at timestamptz, ends_at timestamptz, camera boolean, microphone boolean)
returns void language sql set search_path = '' as $$ select hosting_private.apply(title, starts_at, ends_at, camera, microphone); $$;
create function public.hosting_access_state() returns jsonb
language sql stable set search_path = '' as $$ select hosting_private.access_state(); $$;
revoke execute on function public.hosting_available_places(), public.apply_for_hosting(text,timestamptz,timestamptz,boolean,boolean), public.hosting_access_state() from public;
grant execute on function public.hosting_available_places() to anon, authenticated;
grant execute on function public.apply_for_hosting(text,timestamptz,timestamptz,boolean,boolean), public.hosting_access_state() to authenticated;
create function hosting_private.list_applications() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_app_admin() then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object('name', p.full_name) order by a.submitted_at desc), '[]'::jsonb)
    from hosting_private.applications a left join public.profiles p on p.id = a.user_id);
end;
$$;

create function hosting_private.review_application(applicant uuid, decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  assigned_seat smallint;
  current_status text;
begin
  if auth.uid() is null or not public.is_app_admin() then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(721065, 10);
  select status into current_status from hosting_private.applications where user_id = applicant for update;
  if not found then raise exception 'Application not found'; end if;
  if decision = 'approved' and current_status = 'pending' then
    select candidate into assigned_seat from generate_series(1,10) as g(candidate)
      where not exists (select 1 from hosting_private.applications a where a.seat = candidate)
      order by candidate limit 1;
    if assigned_seat is null then raise exception 'All 10 host places are filled'; end if;
  elsif not ((decision = 'rejected' and current_status = 'pending') or
             (decision = 'inactive' and current_status = 'approved')) then
    raise exception 'This application has already changed';
  end if;
  update hosting_private.applications
    set status = decision, seat = assigned_seat
    where user_id = applicant;
end;
$$;

revoke execute on function hosting_private.list_applications(), hosting_private.review_application(uuid,text) from public;
grant execute on function hosting_private.list_applications(), hosting_private.review_application(uuid,text) to authenticated;

create function public.admin_hosting_applications() returns jsonb
language sql stable set search_path = '' as $$ select hosting_private.list_applications(); $$;
create function public.admin_review_hosting_application(applicant uuid, decision text) returns void
language sql set search_path = '' as $$ select hosting_private.review_application(applicant, decision); $$;
revoke execute on function public.admin_hosting_applications(), public.admin_review_hosting_application(uuid,text) from public;
grant execute on function public.admin_hosting_applications(), public.admin_review_hosting_application(uuid,text) to authenticated;
