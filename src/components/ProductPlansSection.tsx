import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import {PRODUCT_PLANS,type ProductPlan} from "../lib/productPlans";

const ERRORS:Record<string,string>={
  manage_currency_before_premium:"Your current subscription uses another currency. Manage it before switching to a USD plan; we will not create a second subscription automatically.",
  choose_premium_for_existing_pro:"You already have MySession Pro. Choose Premium to combine it with FocusShield in one subscription.",
  manage_existing_subscriptions_before_premium:"You have separate subscriptions. Manage them before switching to Premium so you are not billed twice.",
  choose_focusshield_for_existing_lifetime:"Your Lifetime plan already includes MySession. Choose standalone FocusShield for the additional app and AI Assistant.",
};
export default function ProductPlansSection(){
  const [busy,setBusy]=useState<ProductPlan|null>(null);
  const [error,setError]=useState("");
  const [access,setAccess]=useState<{allowed:boolean;source?:string}|null>(null);
  useEffect(()=>{let cancelled=false;void(async()=>{
    const {data:{session}}=await supabase.auth.getSession();if(!session)return;
    if(new URLSearchParams(window.location.search).get("billing")==="updated") await fetch("/api/billing/create-checkout-session",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({checkoutKind:"sync_entitlement"})});
    const {data,error}=await supabase.rpc("get_focusshield_access");if(!cancelled && !error)setAccess(data);
  })().catch(()=>{if(!cancelled)setError("Could not refresh membership. You can try again from the app.");});return()=>{cancelled=true;};},[]);
  async function checkout(plan:ProductPlan){
    setBusy(plan);setError("");
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session){window.location.assign(`/login?redirect=${encodeURIComponent('/focus-shield#plans')}`);return;}
      const response=await fetch("/api/billing/create-checkout-session",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({plan})});
      const body=await response.json();
      if(!response.ok || !body.url)throw Error(ERRORS[body.error] || "Could not open billing. Please try again.");
      window.location.assign(body.url);
    }catch(error){setError(error instanceof Error ? error.message : "Could not open billing.");}finally{setBusy(null);}
  }
  const founding=access?.allowed && access.source==="founding";
  return <section id="plans" aria-labelledby="focusshield-plans-title" className="product-plans my-12 scroll-mt-6">
    <h2 id="focusshield-plans-title" className="text-3xl font-semibold text-[#202124]">Choose your plan</h2>
    <p className="mt-3 text-gray-600">Get FocusShield on its own or bundle it with full access to MySession.</p>
    <p className="fs-founding mt-3 rounded-2xl bg-[#edf2ff] p-4 text-sm text-[#294b89]">{founding ? "Founding member: your full FocusShield and AI Assistant access is included free." : "Founding members get full FocusShield and AI Assistant access free. Sign in with your MySession account to activate it."}</p>
    <div className="fs-offers mt-6 grid gap-5 md:grid-cols-2">
      {(Object.entries(PRODUCT_PLANS) as [ProductPlan,typeof PRODUCT_PLANS[ProductPlan]][]).map(([code,plan])=><article key={code} data-plan={code} className="flex flex-col rounded-3xl border border-gray-200 bg-white p-7">
        <h3 className="text-2xl font-semibold">{plan.name}</h3>
        <p className="fs-price mt-4">
          <strong className="text-4xl"><span>$</span>{plan.amountUsd}</strong>
          <span className="text-gray-500"> / month</span>
        </p>
        <ul className="my-6 space-y-3 text-sm text-gray-700">{plan.benefits.map(benefit=><li key={benefit}>{benefit}</li>)}</ul>
        <button type="button" disabled={Boolean(busy)||Boolean(founding)} onClick={()=>void checkout(code)} className="mt-auto rounded-full bg-[#5286f6] px-5 py-3 font-semibold text-white transition hover:bg-[#4477e3] disabled:opacity-60">{founding ? "Included for founding members" : busy===code ? "Opening billing…" : access?.allowed && (access.source==="premium" || (code==="focusshield_monthly" && access.source==="focusshield")) ? "Manage subscription" : code==="premium_monthly" ? "Get MySession Premium" : "Get FocusShield + AI"}</button>
      </article>)}
    </div><p className="mt-4 text-sm text-gray-500">Billed monthly. Manage or cancel in Stripe. Paid access continues through the paid period when you cancel renewal.</p>
    {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
  </section>;
}
