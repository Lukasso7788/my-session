-- Invitations are bearer links. Only the admin interface can enumerate them.
create schema trial_private;
revoke all on schema trial_private from public, anon, authenticated;
grant usage on schema trial_private to anon, authenticated;

create table trial_private.links (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 80),
  months integer not null check (months between 1 and 36),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  disabled_at timestamptz
);
create table trial_private.visits (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references trial_private.links(id),
  visited_at timestamptz not null default clock_timestamp()
);
create index trial_visits_link_idx on trial_private.visits(link_id);
create index trial_visits_time_idx on trial_private.visits(visited_at);

create table trial_private.grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  link_id uuid not null references trial_private.links(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null
);
create index trial_grants_link_idx on trial_private.grants(link_id);
alter table trial_private.links enable row level security;
alter table trial_private.visits enable row level security;
alter table trial_private.grants enable row level security;
revoke all on all tables in schema trial_private from public, anon, authenticated;

-- Admin actions share a single authorization gate. A disabled link cannot be
-- reactivated, and the original month's count cannot change after sharing.
create function trial_private.manage_links(p_action text, p_label text, p_months integer, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_app_admin() is not true then
    raise insufficient_privilege;
  end if;
  if p_action = 'create' then
    insert into trial_private.links(label, months, created_by)
    values (btrim(p_label), p_months, auth.uid());
  elsif p_action = 'disable' then
    update trial_private.links set disabled_at = now() where id = p_id and disabled_at is null;
  elsif p_action is distinct from 'list' then
    raise exception 'Unknown trial link action';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'label', l.label, 'months', l.months, 'disabled', l.disabled_at is not null,
      'claims', (select count(*) from trial_private.grants g where g.link_id = l.id)
    ) order by l.created_at desc), '[]'::jsonb) from trial_private.links l
  );
end;
$$;

-- A server timestamp proves the invitation was opened before account creation.
-- No email, IP, fingerprint or user-supplied clock is required.
create function trial_private.visit_link(p_link uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  duration integer;
  receipt uuid;
begin
  select months into duration from trial_private.links where id = p_link and disabled_at is null;
  if not found then return null; end if;
  insert into trial_private.visits(link_id) values (p_link) returning id into receipt;
  return jsonb_build_object('receipt', receipt, 'months', duration);
end;
$$;

create function trial_private.claim_link(p_receipt uuid)
returns text language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  account uuid := auth.uid();
  invitation trial_private.links%rowtype;
  starts timestamptz := now();
  expires timestamptz;
begin
  if account is null then raise insufficient_privilege; end if;
  -- Serialize multiple tabs for one account, including a retry after a lost response.
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));
  if exists (select from trial_private.grants where user_id = account) then return 'already_claimed'; end if;

  select l.* into invitation
  from trial_private.visits v join trial_private.links l on l.id = v.link_id
  join auth.users u on u.id = account
  where v.id = p_receipt and l.disabled_at is null
    and u.created_at >= v.visited_at and u.created_at < v.visited_at + interval '180 days'
    and u.email_confirmed_at is not null and not u.is_anonymous
    and starts <= u.email_confirmed_at + interval '7 days'
  for share of l;
  if not found then return 'ineligible'; end if;

  expires := starts + make_interval(months => invitation.months);
  insert into public.user_entitlements as e
    (user_id, plan, status, source, current_period_start, current_period_end)
  values (account, 'pro_monthly', 'active', 'admin_complimentary_pro', starts, expires)
  on conflict (user_id) do update set
    plan = excluded.plan, status = excluded.status, source = excluded.source,
    current_period_start = starts, current_period_end = expires,
    trial_started_at = null, trial_ends_at = null, updated_at = starts
  where e.plan = 'free' and not coalesce(e.force_paywall, false)
    and e.stripe_subscription_id is null and e.founding_granted_at is null
    and e.lifetime_granted_at is null and (e.current_period_end is null or e.current_period_end <= starts)
    and (e.trial_ends_at is null or e.trial_ends_at <= expires);
  if not found then return 'protected'; end if;
  insert into trial_private.grants(user_id, link_id, starts_at, ends_at)
  values (account, invitation.id, starts, expires);
  return 'granted';
end;
$$;

create function public.manage_trial_links(p_action text, p_label text default null, p_months integer default null, p_id uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select trial_private.manage_links(p_action, p_label, p_months, p_id);
$$;
create function public.visit_trial_link(p_link uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select trial_private.visit_link(p_link);
$$;
create function public.claim_trial_link(p_receipt uuid)
returns text language sql security invoker set search_path = '' as $$
  select trial_private.claim_link(p_receipt);
$$;

revoke execute on all functions in schema trial_private from public, anon, authenticated;
revoke execute on function public.manage_trial_links(text,text,integer,uuid), public.visit_trial_link(uuid), public.claim_trial_link(uuid) from public, anon, authenticated;
grant execute on function trial_private.manage_links(text,text,integer,uuid), public.manage_trial_links(text,text,integer,uuid),
  trial_private.claim_link(uuid), public.claim_trial_link(uuid) to authenticated;
grant execute on function trial_private.visit_link(uuid), public.visit_trial_link(uuid) to anon, authenticated;

select cron.schedule('cleanup-trial-visits', '18 3 * * *',
  $$delete from trial_private.visits where visited_at < now() - interval '188 days'$$);
