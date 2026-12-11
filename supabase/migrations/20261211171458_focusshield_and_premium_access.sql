begin;
alter table public.user_entitlements drop constraint user_entitlements_plan_check;
alter table public.user_entitlements add constraint user_entitlements_plan_check check (plan in ('free','pro_monthly','pro_yearly','lifetime','founding_free','premium_monthly'));
alter table public.billing_plans drop constraint billing_plans_code_check;
alter table public.billing_plans add constraint billing_plans_code_check check (code in ('free','pro_monthly','pro_yearly','lifetime','founding_free','premium_monthly'));
insert into public.billing_plans(code,name,price_usd,billing_interval,sessions_per_week_limit,minutes_per_week_limit,trial_days,is_active,is_public,sort_order)
values ('premium_monthly','MySession Premium',20,'month',null,null,0,true,true,40);
create table public.product_subscriptions (
 stripe_subscription_id text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 plan text not null check (plan in ('focusshield_monthly','premium_monthly')),
 status text not null check (status in ('active','trialing','expired','canceled')),
 current_period_end timestamptz,
 trial_ends_at timestamptz,
 stripe_customer_id text,
 updated_at timestamptz not null default now()
);
create index product_subscriptions_user_id_idx on public.product_subscriptions(user_id);
alter table public.product_subscriptions enable row level security;
revoke all on public.product_subscriptions from anon,authenticated;
grant select on public.product_subscriptions to authenticated;
grant all on public.product_subscriptions to service_role;
create policy product_subscriptions_read_own on public.product_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create or replace function public.get_focusshield_access() returns jsonb
language sql stable security invoker set search_path = '' as $function$
 with core as (select * from public.user_entitlements where user_id=(select auth.uid())),
 grants as (
 select 'founding'::text as source, null::timestamptz as ends_at, true as permanent from core where (plan='founding_free' or founding_granted_at is not null) and status in ('active','trialing')
 union all
 select 'premium', case when status='trialing' then trial_ends_at else current_period_end end, false from core where plan='premium_monthly' and ((status='active' and current_period_end>now()) or (status='trialing' and trial_ends_at>now()))
 union all
 select case when plan='premium_monthly' then 'premium' else 'focusshield' end,case when status='trialing' then trial_ends_at else current_period_end end,false
 from public.product_subscriptions where user_id=(select auth.uid()) and ((status='active' and current_period_end>now()) or (status='trialing' and trial_ends_at>now()))
 ), best as (select * from grants order by permanent desc, ends_at desc nulls first limit 1)
 select jsonb_build_object('allowed',exists(select 1 from best),'aiAssistant',exists(select 1 from best),'source',(select source from best),'expiresAt',(select ends_at from best),'checkedAt',now());
$function$;
revoke all on function public.get_focusshield_access() from public,anon;
grant execute on function public.get_focusshield_access() to authenticated;
commit;
