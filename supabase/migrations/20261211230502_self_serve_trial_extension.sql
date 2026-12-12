alter table hosting_private.trial_extensions add column claimed_at timestamptz;

create or replace function hosting_private.access_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'trialEndsAt', coalesce(e.claimed_at, u.created_at + interval '504 hours') + coalesce(e.days, 0) * interval '24 hours',
    'trialExtended', e.user_id is not null,
    'status', a.status,
    'pendingEndsAt', case when a.status = 'pending' then a.submitted_at + interval '24 hours' end
  )
  from auth.users u
  left join hosting_private.applications a on a.user_id = u.id
  left join hosting_private.trial_extensions e on e.user_id = u.id
  where u.id = auth.uid();
$$;

create function hosting_private.extend_trial() returns void
language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid := auth.uid();
begin
  if account_id is null then raise insufficient_privilege; end if;

  insert into hosting_private.trial_extensions (user_id, days, claimed_at)
  select u.id, 7, now()
  from auth.users u
  where u.id = account_id
    and u.created_at + interval '504 hours' <= now()
    and not exists (
      select 1 from hosting_private.applications a where a.user_id = account_id
        and (a.status = 'approved' or (a.status = 'pending' and a.submitted_at + interval '24 hours' > now()))
    )
    and not exists (
      select 1 from public.user_entitlements e where e.user_id = account_id
        and (e.force_paywall
          or (e.plan in ('lifetime', 'founding_free') and e.status in ('active', 'trialing'))
          or (e.plan in ('pro_monthly', 'pro_yearly', 'premium_monthly') and
             ((e.status = 'active' and e.current_period_end > now()) or
              (e.status = 'trialing' and e.trial_ends_at > now()))))
    )
  on conflict (user_id) do nothing;

  if not found and not exists (select 1 from hosting_private.trial_extensions e where e.user_id = account_id and e.claimed_at is not null and e.claimed_at + e.days * interval '24 hours' > now()) then
    raise exception 'Trial extension unavailable';
  end if;
end;
$$;

create function public.extend_hosting_trial() returns void
language sql security invoker set search_path = '' as $$ select hosting_private.extend_trial(); $$;

revoke execute on function hosting_private.extend_trial(), public.extend_hosting_trial() from public, anon;
grant execute on function hosting_private.extend_trial(), public.extend_hosting_trial() to authenticated;
