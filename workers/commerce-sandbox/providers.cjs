'use strict';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SKU = Object.freeze({
  'pro-monthly':'subscription', 'pro-annual':'subscription',
  'memory-workbook':'payment', 'oop-masterclass':'payment', 'python-projects':'payment'
});
function requireConfig(env) {
  if (env.COMMERCE_MODE !== 'sandbox' || env.COMMERCE_ENABLED !== 'true' ||
      !/^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET || '') ||
      !/^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET || '') ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL || '') ||
      !env.SUPABASE_SERVICE_KEY || !env.SUPABASE_PUBLIC_KEY)
    throw Error('Sandbox configuration missing or unsafe');
  const prices = {};
  for (const sku of Object.keys(SKU)) {
    const price = env['PRICE_' + sku.replaceAll('-','_').toUpperCase()];
    if (!/^price_[A-Za-z0-9]+$/.test(price || '')) throw Error('Missing sandbox price');
    prices[sku] = price;
  }
  if (new Set(Object.values(prices)).size !== Object.keys(SKU).length) throw Error('Duplicate prices');
  return {stripeSecret:env.STRIPE_SECRET, webhookSecret:env.STRIPE_WEBHOOK_SECRET,
    supabase:env.SUPABASE_URL, serviceKey:env.SUPABASE_SERVICE_KEY, publicKey:env.SUPABASE_PUBLIC_KEY, prices};
}
const EXPECTED_PRICES=Object.freeze({
  'pro-monthly':[999,'month'],'pro-annual':[8999,'year'],
  'memory-workbook':[1900,null],'oop-masterclass':[2900,null],'python-projects':[2900,null]
});
function providers(config, transport = fetch) {
  const request = async (url, opts) => {
    const res = await transport(url,{...opts, redirect:'error', signal:AbortSignal.timeout(10000)});
    if (!res.ok) throw Error('Provider request failed');
    return res;
  };
  const stripe = async (path, form, idempotencyKey) => {
    if (!/^sk_test_[A-Za-z0-9]+$/.test(config.stripeSecret || '')) throw Error('Sandbox key required');
    const headers = {Authorization:'Bearer '+config.stripeSecret};
    if (form) headers['Content-Type']='application/x-www-form-urlencoded';
    if (idempotencyKey) headers['Idempotency-Key']=idempotencyKey;
    const response = await request('https://api.stripe.com/v1/'+path,{
      method:form?'POST':'GET',headers,body:form?new URLSearchParams(form).toString():undefined
    });
    const data = await response.json();
    if (data.livemode !== false) throw Error('Non-sandbox Stripe object');
    return data;
  };
  const rpc = async (name, args) => {
    const res = await request(config.supabase+'/rest/v1/rpc/'+name,{
      method:'POST',headers:{apikey:config.serviceKey,Authorization:'Bearer '+config.serviceKey,'Content-Type':'application/json'},
      body:JSON.stringify(args)
    });
    return res.status===204?null:res.json();
  };
  const authRequest=async (path, body, token)=>{
    const headers={apikey:config.publicKey,'Content-Type':'application/json'};
    if(token) headers.Authorization='Bearer '+token;
    const res=await transport(config.supabase+'/auth/v1/'+path,{
      method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)
    });
    if(!res.ok){
      if([400,401,403,422,429].includes(res.status)) return null;
      throw Error('Auth provider unavailable');
    }
    return res.status===204?{}:res.json();
  };
  return {
    async validatePrices(){
      for(const [sku,[amount,interval]] of Object.entries(EXPECTED_PRICES)){
        const id=config.prices[sku];
        if(!/^price_[A-Za-z0-9]+$/.test(id||'')) throw Error('Invalid sandbox price');
        const price=await stripe('prices/'+id);
        if(price.id!==id||price.active!==true||price.currency!=='eur'||price.unit_amount!==amount||
          price.type!==(interval?'recurring':'one_time')||
          (interval?(price.recurring?.interval!==interval||price.recurring?.interval_count!==1||price.recurring?.usage_type!=='licensed'):price.recurring!=null))
          throw Error('Sandbox price mismatch');
      }
    },
    async signup(email,password){
      // Supabase must be configured for email confirmation. Never return signup tokens.
      await authRequest('signup',{email,password});
    },
    async login(email,password){
      const data=await authRequest('token?grant_type=password',{email,password});
      const token=data?.access_token;
      if(typeof token!=='string'||token.length>8192||!/^[-.\w]+$/.test(token)) return null;
      return token;
    },
    async logout(token){
      return (await authRequest('logout?scope=local',{},token))!==null;
    },
    async portal(customer){
      if(!/^cus_[A-Za-z0-9]+$/.test(customer||'')) throw Error('Invalid customer');
      const result=await stripe('billing_portal/sessions',{customer,return_url:'http://127.0.0.1:4174/console'});
      const url=new URL(result.url);
      if(result.customer!==customer||url.origin!=='https://billing.stripe.com'||url.username||url.password)
        throw Error('Invalid portal response');
      return {url:url.href};
    },
    async identity(token) {
      if (typeof token !== 'string' || token.length > 8192 || !/^[-.\w]+$/.test(token)) return null;
      const response = await transport(config.supabase+'/auth/v1/user',{
        headers:{apikey:config.publicKey,Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)
      });
      if (response.status===401 || response.status===403) return null;
      if (!response.ok) throw Error('Auth provider unavailable');
      const user = await response.json();
      return UUID.test(user.id || '') && user.email_confirmed_at && !user.is_anonymous ? user.id : null;
    },
    async checkout(user,sku,requestId) {
      const session = await stripe('checkout/sessions',{
        mode:SKU[sku], 'line_items[0][price]':config.prices[sku], 'line_items[0][quantity]':'1',
        client_reference_id:user, 'metadata[sku]':sku,
        success_url:'http://127.0.0.1:4174/returned', cancel_url:'http://127.0.0.1:4174/cancelled'
      },'commerce-'+user+'-'+requestId);
      if (!/^cs_test_[A-Za-z0-9_]+$/.test(session.id||'')) throw Error('Invalid sandbox checkout');
      const url = new URL(session.url);
      if (url.origin!=='https://checkout.stripe.com'||url.username||url.password) throw Error('Invalid checkout URL');
      // Record the server-generated identity and product before returning the URL.
      await rpc('commerce_register_checkout',{p_session:session.id,p_user:user,p_sku:sku,p_price:config.prices[sku]});
      return {id:session.id,url:url.href};
    },
    async getSession(id) {
      if (!/^cs_test_[A-Za-z0-9_]+$/.test(id)) throw Error('Invalid checkout ID');
      return stripe('checkout/sessions/'+id+'?expand%5B%5D=line_items&expand%5B%5D=payment_intent.latest_charge&expand%5B%5D=subscription.latest_invoice');
    },
    getCheckout:id=>rpc('commerce_find_checkout',{p_session:id}),
    listCheckouts:user=>rpc('commerce_list_checkouts',{p_user:user}),
    recordVerified:(event,id)=>rpc('commerce_verify_checkout',{p_event:event,p_session:id}),
    async download(sku) {
      // Fixed server-side object mapping, private bucket only.
      const res = await request(config.supabase+'/storage/v1/object/authenticated/commerce-private/'+sku+'.zip',{
        headers:{apikey:config.serviceKey,Authorization:'Bearer '+config.serviceKey}
      });
      return res;
    }
  };
}
module.exports={UUID,SKU,requireConfig,providers};
