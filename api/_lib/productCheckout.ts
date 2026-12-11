import {createHash} from "node:crypto";
import type {Stripe} from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PRODUCT_PLANS, isFoundingMember, type ProductPlan } from "../../src/lib/productPlans.js";
import { createSupabaseBillingStore, desiredStateFromSubscription, syncSubscription } from "./stripeEntitlementSync.js";

export async function createProductCheckout(stripe: Stripe, db: SupabaseClient, user: { id:string; email?:string }, plan:ProductPlan, appUrl:string) {
  const { data:core,error } = await db.from("user_entitlements").select("*").eq("user_id",user.id).maybeSingle();
  if(error) throw error;
  if(isFoundingMember(core)) return {url:`${appUrl}/focus-shield?access=founding`,included:true};
  const expected=PRODUCT_PLANS[plan];
  const priceId=plan==="premium_monthly" ? process.env.STRIPE_PRICE_PREMIUM_MONTHLY : process.env.STRIPE_PRICE_FOCUSSHIELD_MONTHLY;
  if(!priceId) throw Error("product_price_not_configured");
  const price=await stripe.prices.retrieve(priceId);
  if(!price.active || price.currency!=="usd" || price.unit_amount!==expected.amountUsd*100 || price.recurring?.interval!=="month" || price.recurring.interval_count!==1) throw Error("product_price_mismatch");
  const {data:products,error:productError}=await db.from("product_subscriptions").select("stripe_subscription_id").eq("user_id",user.id);
  if(productError) throw productError;
  // A missed webhook must not allow buying the same active subscription again.
  const discovered=typeof stripe.subscriptions.search === "function"
    ? (await stripe.subscriptions.search({query:`metadata['supabase_user_id']:'${user.id}'`,limit:100})).data.filter(sub=>sub.metadata?.supabase_user_id===user.id) : [];
  const ids=[...new Set([core?.stripe_subscription_id,...(products||[]).map(row=>row.stripe_subscription_id),...discovered.map(sub=>sub.id)].filter(Boolean))] as string[];
  const active=[];
  for(const id of ids){
    const sub=await stripe.subscriptions.retrieve(id);
    const desired=desiredStateFromSubscription(sub,core);
    if(desired.hasAccess) {
      if(desired.plan==="focusshield_monthly" || desired.plan==="premium_monthly") await syncSubscription({stripe,store:createSupabaseBillingStore(db)},sub.id,{expectedUserId:user.id});
      active.push({sub,plan:desired.plan});
    }
  }
  const full=active.find(row=>row.plan==="premium_monthly");
  const standalone=active.find(row=>row.plan==="focusshield_monthly");
  const pro=active.find(row=>row.plan==="pro_monthly" || row.plan==="pro_yearly");
  const existing=full || (plan==="focusshield_monthly" ? standalone : pro || standalone);
  if(plan==="focusshield_monthly" && pro && !full && !standalone) throw Error("choose_premium_for_existing_pro");
  if(plan==="premium_monthly" && pro && standalone) throw Error("manage_existing_subscriptions_before_premium");
  if(plan==="premium_monthly" && core?.plan==="lifetime") throw Error("choose_focusshield_for_existing_lifetime");
  if(existing){
    const customer=typeof existing.sub.customer==="string" ? existing.sub.customer : existing.sub.customer.id;
    if(existing.sub.items.data[0]?.price?.currency && existing.sub.items.data[0].price.currency!=="usd")throw Error("manage_currency_before_premium");
    const upgrade=plan==="premium_monthly" && existing.plan!=="premium_monthly";
    const portal=await stripe.billingPortal.sessions.create({customer,...(process.env.STRIPE_PRODUCT_PORTAL_CONFIGURATION_ID ? {configuration:process.env.STRIPE_PRODUCT_PORTAL_CONFIGURATION_ID} : {}),return_url:`${appUrl}/focus-shield`,
      ...(upgrade ? {flow_data:{type:"subscription_update_confirm" as const,subscription_update_confirm:{subscription:existing.sub.id,items:[{id:existing.sub.items.data[0].id,price:priceId,quantity:1}]},after_completion:{type:"redirect" as const,redirect:{return_url:`${appUrl}/focus-shield?billing=updated`}}}} : {}),
    });
    return {url:portal.url,existing:true,upgrade};
  }
  const metadata={checkout_kind:"subscription",plan,entitlement_plan:plan,supabase_user_id:user.id};
  const session=await stripe.checkout.sessions.create({mode:"subscription",line_items:[{price:priceId,quantity:1}],
    client_reference_id:user.id,...(core?.stripe_customer_id ? {customer:core.stripe_customer_id} : {customer_email:user.email}),
    metadata,subscription_data:{metadata},success_url:`${appUrl}/pricing/success?session_id={CHECKOUT_SESSION_ID}`,cancel_url:`${appUrl}/focus-shield?checkout=cancelled`,
  },{idempotencyKey:`product-checkout:${user.id}:${plan}:${createHash("sha256").update(ids.sort().join(",")).digest("hex").slice(0,16)}:${new Date().toISOString().slice(0,10)}`});
  return {url:session.url};
}

export async function refreshProductSubscriptions(stripe:Stripe,db:SupabaseClient,userId:string){
  const {data,error}=await db.from("product_subscriptions").select("stripe_subscription_id").eq("user_id",userId).limit(20);
  if(error) throw error;
  const store=createSupabaseBillingStore(db);
  const found=typeof stripe.subscriptions.search==="function" ? (await stripe.subscriptions.search({query:`metadata['supabase_user_id']:'${userId}'`,limit:100})).data.filter(sub=>sub.metadata?.supabase_user_id===userId && (sub.metadata?.plan==="focusshield_monthly" || sub.metadata?.plan==="premium_monthly" || sub.items?.data?.some(item=>item.price.id===process.env.STRIPE_PRICE_FOCUSSHIELD_MONTHLY || item.price.id===process.env.STRIPE_PRICE_PREMIUM_MONTHLY))) : [];
  const ids=new Set([...(data||[]).map(row=>row.stripe_subscription_id),...found.map(sub=>sub.id)]);
  for(const id of ids) await syncSubscription({stripe,store},id,{expectedUserId:userId});
}
