-- Isolated test databases only. Require a fixture admin and roll back all inserts.
begin;
do $$
declare
  admin_id uuid := (select user_id from public.admin_users limit 1);
  student uuid := gen_random_uuid();
  protected_user uuid := gen_random_uuid();
  code uuid;
  receipt uuid;

  result text;
begin
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if admin_id is null then raise exception 'Create a fixture admin first'; end if;
  begin
    perform public.manage_trial_links('create', 'Invalid duration', 0);
    raise exception 'zero month grant';
  exception when check_violation then null;
  end;
  code := (public.manage_trial_links('create','Trial link rollback verification',3)->0->>'id')::uuid;
  receipt := (public.visit_trial_link(code)->>'receipt')::uuid;
  if public.claim_trial_link(receipt) <> 'ineligible' then raise exception 'existing account'; end if;
  insert into auth.users(id, email, created_at, updated_at, email_confirmed_at, raw_user_meta_data, raw_app_meta_data)
    values (student,student::text||'@example.invalid',clock_timestamp(),now(),now(),'{}','{}'),
      (protected_user,protected_user::text||'@example.invalid',clock_timestamp(),now(),now(),'{}','{}');
  perform set_config('request.jwt.claim.sub',student::text,true);
  begin
    perform public.manage_trial_links('create','unprivileged',1);
    raise exception 'admin gate failed';
  exception when insufficient_privilege then null;
  end;
  insert into public.user_entitlements(user_id,plan,status,source,trial_ends_at)
  values (student,'free','trialing','bootstrap',now()+interval '7 days')
  on conflict(user_id) do nothing;
  result := public.claim_trial_link(receipt);
  if result <> 'granted' or not exists (
    select from public.user_entitlements where user_id=student and current_period_end=now()+interval '3 months' and plan='pro_monthly' and status='active'
  ) then raise exception 'grant failed: %',result; end if;
  if public.claim_trial_link(receipt) <> 'already_claimed' then raise exception 'replay'; end if;
  perform set_config('request.jwt.claim.sub',protected_user::text,true);
  insert into public.user_entitlements(user_id,plan,status) values(protected_user,'lifetime','active')
    on conflict(user_id) do update set plan='lifetime', status='active';
  if public.claim_trial_link(receipt) <> 'protected' then raise exception 'existing plan'; end if;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if (public.manage_trial_links('list')->0->>'claims')::int <> 1 then raise exception 'count'; end if;
  perform public.manage_trial_links('disable',p_id=>code);
  if public.visit_trial_link(code) is not null then raise exception 'disabled link'; end if;
  perform set_config('request.jwt.claim.sub',protected_user::text,true);
  if public.claim_trial_link(receipt) <> 'ineligible' then raise exception 'pending disabled'; end if;
  if not exists (select from public.user_entitlements where user_id=student and current_period_end=now()+interval '3 months') then raise exception 'revoked previous'; end if;
end;
$$;
select 'ok' as signup_trial_checks;
rollback;
