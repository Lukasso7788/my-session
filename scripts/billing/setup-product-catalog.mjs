import Stripe from 'stripe';
if(process.env.MYSESSION_PRODUCT_SETUP!=='1')process.exit(0);
const stripe=new Stripe(process.env.STRIPE_SECRET_KEY,{apiVersion:'2026-03-25.dahlia'});
(async()=>{
 const account=await stripe.accounts.retrieve();
 const result={accountId:account.id,live:process.env.STRIPE_SECRET_KEY.startsWith('sk_live_')||process.env.STRIPE_SECRET_KEY.startsWith('rk_live_')};
 for(const [code,name,amount] of [['focusshield','FocusShield + AI Assistant',1000],['premium','MySession Premium',2000]]){
  const key=`mysession_${code}_monthly_v1`;
  let price=(await stripe.prices.list({lookup_keys:[key],limit:1})).data[0];
  if(!price){const product=await stripe.products.create({name,metadata:{mysession_product:code}},{idempotencyKey:`mysession:${code}:product:v1`});price=await stripe.prices.create({product:product.id,currency:'usd',unit_amount:amount,recurring:{interval:'month'},lookup_key:key},{idempotencyKey:`mysession:${code}:monthly-price:v1`});}
  if(!price.active||price.unit_amount!==amount||price.currency!=='usd'||price.recurring?.interval!=='month'||price.recurring.interval_count!==1)throw Error('Price mismatch');
  result[code]={priceId:price.id,productId:typeof price.product==='string'?price.product:price.product.id};
 }
 const configs=await stripe.billingPortal.configurations.list({active:true,limit:100});let config=configs.data.find(c=>c.metadata?.mysession_catalog==='focusshield-premium-v1');
 if(!config)config=await stripe.billingPortal.configurations.create({business_profile:{headline:'MySession and FocusShield'},default_return_url:'https://mysession.club/focus-shield',metadata:{mysession_catalog:'focusshield-premium-v1'},features:{invoice_history:{enabled:true},payment_method_update:{enabled:true},subscription_cancel:{enabled:true,mode:'at_period_end',proration_behavior:'none'},subscription_update:{enabled:true,default_allowed_updates:['price'],proration_behavior:'always_invoice',products:[{product:result.focusshield.productId,prices:[result.focusshield.priceId]},{product:result.premium.productId,prices:[result.premium.priceId]}]}}},{idempotencyKey:'mysession:product-portal:v1'});
 const portalProducts=new Map([[result.focusshield.productId,[result.focusshield.priceId]],[result.premium.productId,[result.premium.priceId]]]);
 for(const envName of ['STRIPE_PRICE_PRO_MONTHLY','STRIPE_PRICE_PRO_YEARLY']){
  const id=process.env[envName];if(!id)continue;const price=await stripe.prices.retrieve(id);
  if(price.active && price.currency==='usd' && price.recurring){const product=typeof price.product==='string'?price.product:price.product.id;portalProducts.set(product,[...(portalProducts.get(product)||[]),price.id]);}
 }
 await stripe.billingPortal.configurations.update(config.id,{features:{subscription_update:{enabled:true,default_allowed_updates:['price'],proration_behavior:'always_invoice',products:[...portalProducts].map(([product,prices])=>({product,prices}))}}});
 result.portalConfigurationId=config.id;console.log('MYSESSION_PRODUCT_CATALOG='+JSON.stringify(result));
})().catch(error=>{console.error('Product catalog setup failed:',error.type||error.name,error.code||'');process.exitCode=1;});
