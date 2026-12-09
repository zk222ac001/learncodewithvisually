'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {providers}=require('../workers/commerce-sandbox/providers.cjs');
const {createService}=require('../workers/commerce-sandbox/service.cjs');
const {handler}=require('../workers/commerce-sandbox/server.cjs');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const config={stripeSecret:'sk_test_FICTIONAL',supabase:'https://fixture.supabase.co',publicKey:'public-fixture',
  prices:{'pro-monthly':'price_A','pro-annual':'price_B','memory-workbook':'price_C','oop-masterclass':'price_D','python-projects':'price_E'}};
const password='synthetic-password';
test('sandbox price startup preflight checks all five prices, currency, interval, amount and live mode',async()=>{
  const values=[['price_A',999,'month'],['price_B',8999,'year'],['price_C',1900,null],['price_D',2900,null],['price_E',2900,null]];
  for(const change of [null,{unit_amount:1},{currency:'usd'},{livemode:true},{active:false},{recurring:{interval:'year',interval_count:2,usage_type:'licensed'}}]){
    let count=0;
    const p=providers(config,async(url,opts)=>{
      const [id,amount,interval]=values[count++];
      assert.equal(url,'https://api.stripe.com/v1/prices/'+id);assert.equal(opts.redirect,'error');
      return Response.json({id,livemode:false,active:true,currency:'eur',unit_amount:amount,type:interval?'recurring':'one_time',
        recurring:interval?{interval,interval_count:1,usage_type:'licensed'}:null,...change});
    });
    if(change){await assert.rejects(p.validatePrices(),/Sandbox price mismatch|Non-sandbox/);assert.equal(count,1);}
    else{await p.validatePrices();assert.equal(count,5);}
  }
});
test('auth adapter sends credentials only to fixed Supabase endpoint; never returns signup or refresh token',async()=>{
  let call=0;
  const p=providers(config,async(url,opts)=>{
    const routes=['signup','token?grant_type=password','logout?scope=local'];
    assert.equal(url,'https://fixture.supabase.co/auth/v1/'+routes[call]);
    assert.equal(opts.headers.apikey,'public-fixture');assert.equal(opts.redirect,'error');
    if(call<2)assert.deepEqual(JSON.parse(opts.body),{email:'test@example.test',password});
    if(call++===2){assert.equal(opts.headers.Authorization,'Bearer test.token');return new Response(null,{status:204});}
    return Response.json({access_token:'test.token',refresh_token:'never-return'});
  });
  assert.equal(await p.signup('test@example.test',password),undefined);
  assert.equal(await p.login('test@example.test',password),'test.token');
  assert.equal(await p.logout('test.token'),true);
});
test('billing portal validates customer, exact origin and non-live provider response',async()=>{
  for(const [changes,valid] of [[{},true],[{customer:'cus_OTHER'},false],[{livemode:true},false],[{url:'https://billing.stripe.com.evil.example/'},false],[{url:'https://user@billing.stripe.com/'},false]]){
    const p=providers(config,async(url,opts)=>{
      assert.equal(url,'https://api.stripe.com/v1/billing_portal/sessions');
      const body=new URLSearchParams(opts.body);assert.equal(body.get('customer'),'cus_TEST');assert.equal(body.get('return_url'),'http://127.0.0.1:4174/console');
      return Response.json({livemode:false,customer:'cus_TEST',url:'https://billing.stripe.com/p/session/test_fixture',...changes});
    });
    if(valid)assert.equal(new URL((await p.portal('cus_TEST')).url).origin,'https://billing.stripe.com');
    else await assert.rejects(p.portal('cus_TEST'),/Invalid portal response|Non-sandbox/);
  }
});
function fixture(){
  const row={session_id:'cs_test_fixture',user_id:A,sku:'pro-monthly',price_id:'price_A',verified:true};
  const session={id:row.session_id,livemode:false,client_reference_id:A,metadata:{sku:row.sku},mode:'subscription',
    status:'complete',payment_status:'paid',customer:'cus_TEST',line_items:{has_more:false,data:[{quantity:1,price:{id:row.price_id}}]},
    subscription:{livemode:false,customer:'cus_TEST',status:'active',latest_invoice:{livemode:false,status:'paid'},items:{has_more:false,data:[{price:{id:row.price_id},quantity:1,current_period_end:2000000000}]}}};
  let loggedOut=false,confirmed=true;
  const p={identity:async token=>token==='a'&&!loggedOut&&confirmed?A:token==='b'?B:null,
    signup:async()=>{},login:async()=> 'a',logout:async()=>{loggedOut=true;return true;},
    listCheckouts:async id=>id===A?[row]:[],getSession:async()=>session,
    checkout:async(id,sku)=>({id,sku,url:'https://checkout.stripe.com/c/pay/cs_test_fixture'}),
    portal:async customer=>({customer,url:'https://billing.stripe.com/p/session/test_fixture'})};
  return {p,row,session,confirm:v=>{confirmed=v;},service:createService({provider:p,webhookSecret:'whsec_FIXTURE',clock:()=>1800000000000})};
}
test('service never opens another customer portal or authorizes unconfirmed identity',async()=>{
  const f=fixture();f.confirm(false);
  await assert.rejects(f.service.login('test@example.test',password),{status:401});
  f.confirm(true);
  await assert.rejects(f.service.login('bad',password),{status:400});
  assert.equal((await f.service.login('test@example.test',password)).token,'a');
  await assert.rejects(f.service.portal('b'),{status:403});
  assert.equal((await f.service.portal('a')).customer,'cus_TEST');
  f.session.subscription.customer='cus_OTHER';
  await assert.rejects(f.service.portal('a'),{status:503});
  f.session.subscription.customer='cus_TEST';f.session.subscription.status='canceled';
  assert.equal((await f.service.portal('a')).customer,'cus_TEST');
  assert.equal((await f.service.me('a')).pro,false);
  await f.service.logout('a');await assert.rejects(f.service.me('a'),{status:401});
});
test('local HTTP console requires exact host/origin and custom header; real route flow with synthetic provider',async()=>{
  const f=fixture();let now=0;
  const server=http.createServer(handler(f.service,{clock:()=>now}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    function req(path,{method='GET',body,token,headers={}}={}){
      return new Promise((resolve,reject)=>{
        const request=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,
          headers:{Host:'127.0.0.1:4174',Origin:'http://127.0.0.1:4174','X-Commerce-Console':'1',
            'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers}},res=>{
            let data='';res.on('data',d=>data+=d);res.on('end',()=>resolve({status:res.statusCode,data,headers:res.headers}));});
        request.on('error',reject);request.end(body===undefined?undefined:JSON.stringify(body));
      });
    }
    const consolePage=await req('/console');assert.equal(consolePage.status,200);assert.match(consolePage.data,/LOCAL SANDBOX ONLY/);
    assert.equal(consolePage.headers['cache-control'],'no-store');assert.match(consolePage.headers['content-security-policy'],/connect-src 'self'/);
    const auth={method:'POST',body:{email:'test@example.test',password}};
    assert.equal((await req('/api/auth/login',{...auth,headers:{Origin:'https://evil.example'}})).status,403);
    assert.equal((await req('/api/auth/login',{...auth,headers:{'X-Commerce-Console':'0'}})).status,403);
    assert.equal((await req('/api/auth/login',{...auth,headers:{Host:'evil.example'}})).status,403);
    assert.equal((await req('/api/auth/signup',auth)).status,200);
    const login=await req('/api/auth/login',auth);assert.equal(login.status,200);assert.equal(JSON.parse(login.data).token,'a');
    assert.equal((await req('/api/me',{token:'a'})).status,200);
    assert.equal((await req('/api/billing/portal',{method:'POST',body:{customer:'cus_OTHER'},token:'b'})).status,403);
    assert.equal((await req('/api/billing/portal',{method:'POST',body:{customer:'cus_OTHER'},token:'a'})).status,200);
    assert.equal((await req('/api/pro/lab',{token:'a'})).status,200);
    assert.equal((await req('/api/webhooks/stripe',{method:'POST',body:{}})).status,403);
    assert.equal((await req('/api/auth/logout',{method:'POST',body:{},token:'a'})).status,200);
    assert.equal((await req('/api/me',{token:'a'})).status,401);
    for(let i=0;i<3;i++)await req('/api/auth/login',auth);
    assert.equal((await req('/api/auth/login',auth)).status,429);
    now=60000;assert.notEqual((await req('/api/auth/login',auth)).status,429);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
