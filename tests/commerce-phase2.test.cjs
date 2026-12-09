'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {requireConfig,providers}=require('../workers/commerce-sandbox/providers.cjs');
const {createService,verifyWebhook,entitled}=require('../workers/commerce-sandbox/service.cjs');
const {handler}=require('../workers/commerce-sandbox/server.cjs');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const now=1800000000000, secret='whsec_FICTIONAL';
const row=(sku='memory-workbook')=>({session_id:'cs_test_fixture',user_id:A,sku,price_id:'price_TEST',verified:false});
function session(r){
  const mode=r.sku.startsWith('pro-')?'subscription':'payment';
  return {id:r.session_id,livemode:false,client_reference_id:r.user_id,metadata:{sku:r.sku},mode,
    status:'complete',payment_status:'paid',line_items:{has_more:false,data:[{quantity:1,price:{id:r.price_id}}]},
    payment_intent:{livemode:false,status:'succeeded',latest_charge:{livemode:false,paid:true,refunded:false,disputed:false,amount_refunded:0}},
    subscription:{livemode:false,status:'active',latest_invoice:{livemode:false,status:'paid'},
      items:{has_more:false,data:[{price:{id:r.price_id},quantity:1,current_period_end:now/1000+3600}]}}};
}
function signed(event,time=now){
  const raw=Buffer.from(JSON.stringify(event)), t=Math.floor(time/1000);
  return [raw,'t='+t+',v1='+crypto.createHmac('sha256',secret).update(t+'.').update(raw).digest('hex')];
}
function fixture(sku){
  const r=row(sku),s=session(r),events=new Set();let downloads=0;
  const provider={identity:async token=>token==='a'?A:token==='b'?B:null,
    checkout:async(id,sku,requestId)=>({id,sku,requestId}),getCheckout:async id=>id===r.session_id?r:null,
    getSession:async()=>s,listCheckouts:async id=>id===A?[r]:[],
    recordVerified:async(event)=>{events.add(event);r.verified=true;},
    download:async()=>{downloads++;return new Response('synthetic file');}};
  const service=createService({provider,webhookSecret:secret,clock:()=>now});
  const event={id:'evt_fixture',livemode:false,type:'checkout.session.completed',data:{object:{id:r.session_id}}};
  return {r,s,service,event,events,provider,downloads:()=>downloads};
}
test('configuration is opt-in and rejects live keys/missing or duplicate prices',()=>{
  const env={COMMERCE_MODE:'sandbox',COMMERCE_ENABLED:'true',STRIPE_SECRET:'sk_test_FICTIONAL',
    STRIPE_WEBHOOK_SECRET:secret,SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLIC_KEY:'public-fixture',
    SUPABASE_SERVICE_KEY:'private-fixture',PRICE_PRO_MONTHLY:'price_A',PRICE_PRO_ANNUAL:'price_B',
    PRICE_MEMORY_WORKBOOK:'price_C',PRICE_OOP_MASTERCLASS:'price_D',PRICE_PYTHON_PROJECTS:'price_E'};
  assert.equal(requireConfig(env).prices['pro-monthly'],'price_A');
  for(const changes of [{COMMERCE_ENABLED:'false'},{STRIPE_SECRET:'sk_live_FICTIONAL'},
    {SUPABASE_URL:'https://fixture.supabase.co.evil.example'},{PRICE_PRO_ANNUAL:'price_A'},{SUPABASE_SERVICE_KEY:''}])
    assert.throws(()=>requireConfig({...env,...changes}),/configuration|Duplicate/);
});
test('Supabase verifies identity through configured provider; rejects anonymous and unconfirmed accounts',async()=>{
  for(const [response,expected] of [[{id:A,email_confirmed_at:'timestamp',is_anonymous:false},A],
    [{id:A,is_anonymous:true,email_confirmed_at:'timestamp'},null],[{id:A},null]]){
    const p=providers({supabase:'https://fixture.supabase.co',publicKey:'public-fixture'},async(url,opts)=>{
      assert.equal(url,'https://fixture.supabase.co/auth/v1/user');assert.equal(opts.headers.Authorization,'Bearer abc.def.ghi');
      assert.equal(opts.redirect,'error');return Response.json(response);
    });
    assert.equal(await p.identity('abc.def.ghi'),expected);
  }
  const p=providers({},async()=>{throw Error('must not fetch')});
  assert.equal(await p.identity(undefined),null);
});
test('Stripe Checkout uses fixed price and verified identity; records before returning; rejects live response',async()=>{
  let register=0;const config={stripeSecret:'sk_test_FICTIONAL',supabase:'https://fixture.supabase.co',
    serviceKey:'service-fixture',prices:{'memory-workbook':'price_TEST'}};
  const p=providers(config,async(url,opts)=>{
    if(url==='https://api.stripe.com/v1/checkout/sessions'){
      const body=new URLSearchParams(opts.body);
      assert.equal(body.get('client_reference_id'),A);assert.equal(body.get('line_items[0][price]'),'price_TEST');
      assert.equal(opts.headers['Idempotency-Key'],'commerce-'+A+'-'+B);
      return Response.json({id:'cs_test_fixture',livemode:false,url:'https://checkout.stripe.com/c/pay/cs_test_fixture'});
    }
    assert.equal(url,'https://fixture.supabase.co/rest/v1/rpc/commerce_register_checkout');
    assert.equal(JSON.parse(opts.body).p_user,A);register++;return Response.json(null);
  });
  assert.equal((await p.checkout(A,'memory-workbook',B)).id,'cs_test_fixture');assert.equal(register,1);
  const live=providers(config,async()=>Response.json({livemode:true}));
  await assert.rejects(live.checkout(A,'memory-workbook',B),/Non-sandbox/);
});
test('checkout rejects deceptive or insecure Stripe redirect URLs before registering',async()=>{
  const config={stripeSecret:'sk_test_FICTIONAL',supabase:'https://fixture.supabase.co',
    serviceKey:'service-fixture',prices:{'memory-workbook':'price_TEST'}};
  for(const url of [
    'https://checkout.stripe.com.evil.example/c/pay/test',
    'https://evil.example/checkout.stripe.com',
    'https://checkout.stripe.com@evil.example/c/pay/test',
    'https://evil.example@checkout.stripe.com/c/pay/test',
    'http://checkout.stripe.com/c/pay/test',
    'https://checkout.stripe.com:8443/c/pay/test'
  ]){
    let calls=0;
    const p=providers(config,async(endpoint)=>{
      assert.equal(endpoint,'https://api.stripe.com/v1/checkout/sessions');
      calls++;
      return Response.json({id:'cs_test_fixture',livemode:false,url});
    });
    await assert.rejects(p.checkout(A,'memory-workbook',B),/Invalid checkout URL/);
    assert.equal(calls,1);
  }
});
test('signed raw body rejects tampering, stale time, duplicate timestamp and live events',()=>{
  const f=fixture(),[raw,sig]=signed(f.event);
  assert.equal(verifyWebhook(raw,sig,secret,now).id,f.event.id);
  for(const [body,header] of [[Buffer.concat([raw,Buffer.from(' ')]),sig],[raw,sig+',t=1800000000'],signed(f.event,now-301000),signed({...f.event,livemode:true})])
    assert.throws(()=>verifyWebhook(body,header,secret,now));
});
test('checkout cannot be initiated anonymously or with an arbitrary SKU',async()=>{
  const f=fixture();
  await assert.rejects(f.service.checkout(null,'memory-workbook',B),{status:401});
  await assert.rejects(f.service.checkout('a','constructor',B),{status:400});
  await assert.rejects(f.service.checkout('a','memory-workbook','bad'),{status:400});
  assert.equal((await f.service.checkout('a','memory-workbook',B)).id,A);
});
test('webhook verifies known registration; replay safe; unpaid, wrong price or other user cannot unlock',async()=>{
  const f=fixture();assert.deepEqual(await f.service.me('a'),{pro:false,purchases:[]});
  f.s.payment_status='unpaid';assert.equal((await f.service.webhook(...signed(f.event))).pending,true);
  assert.equal(f.r.verified,false);f.s.payment_status='paid';
  f.s.line_items.data[0].price.id='price_WRONG';
  await assert.rejects(f.service.webhook(...signed(f.event)),{status:400});
  f.s.line_items.data[0].price.id=f.r.price_id;
  await f.service.webhook(...signed(f.event));await f.service.webhook(...signed(f.event));
  assert.equal(f.events.size,1);
  assert.deepEqual(await f.service.me('a'),{pro:false,purchases:['memory-workbook']});
  assert.deepEqual(await f.service.me('b'),{pro:false,purchases:[]});
  await assert.rejects(f.service.download('b','memory-workbook'),{status:403});
  assert.equal(f.downloads(),0);
  await f.service.download('a','memory-workbook');assert.equal(f.downloads(),1);
  f.s.payment_intent.latest_charge.amount_refunded=1;
  await assert.rejects(f.service.download('a','memory-workbook'),{status:403});
  assert.equal(f.downloads(),1);
});
test('subscription sample checks current status and period on every request',async()=>{
  const f=fixture('pro-monthly');await assert.rejects(f.service.lab('a'),{status:403});
  await f.service.webhook(...signed(f.event));assert.match((await f.service.lab('a')).title,/sandbox sample/);
  assert.equal((await f.service.me('a')).pro,true);
  await assert.rejects(f.service.lab('b'),{status:403});
  f.s.subscription.status='past_due';await assert.rejects(f.service.lab('a'),{status:403});
  f.s.subscription.status='active';f.s.subscription.items.data[0].current_period_end=now/1000;
  await assert.rejects(f.service.lab('a'),{status:403});
  f.s.subscription.items.data[0].current_period_end=now/1000+1;
  f.s.subscription.latest_invoice.status='open';assert.equal(entitled(f.s,f.r,now),false);
});
test('provider failures cannot grant access; return URL cannot grant access',async()=>{
  const f=fixture();await f.service.webhook(...signed(f.event));
  f.provider.getSession=async()=>{throw Error('provider offline');};
  await assert.rejects(f.service.download('a','memory-workbook'),/provider offline/);
  assert.equal(f.downloads(),0);
  const server=require('node:http').createServer(handler(f.service));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const request=(path,headers={})=>new Promise((resolve,reject)=>{
      require('node:http').get({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:'127.0.0.1:4174',...headers}},res=>{
        let data='';res.on('data',d=>data+=d);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(data)}));
      }).on('error',reject);
    });
    assert.equal((await request('/returned')).status,200);
    assert.equal((await request('/api/me')).status,401);
    assert.equal((await request('/api/me',{Origin:'https://evil.example'})).status,403);
    assert.equal((await request('/api/me',{Host:'evil.example'})).status,403);
    assert.equal((await request('/api/me',{Authorization:'Bearer a'})).status,503);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
test('direct provider refuses a live Stripe key before any transport call',async()=>{
  const p=providers({stripeSecret:'sk_live_FICTIONAL',prices:{'memory-workbook':'price_TEST'}},async()=>{throw Error('must not fetch')});
  await assert.rejects(p.checkout(A,'memory-workbook',B),/Sandbox key required/);
});
