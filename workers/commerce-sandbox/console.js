'use strict';
(()=>{
  const el=id=>document.getElementById(id);
  if(location.origin!=='http://127.0.0.1:4174'){el('notice').textContent='This console runs only on the local sandbox server.';return;}
  let token=null,busy=false,requestId=null,requestSku=null;
  const actions=['signup','login','logout','checkout','portal','refresh','lab','download'];
  function update(){
    for(const id of actions)el(id).disabled=busy||(['signup','login'].includes(id)?Boolean(token):!token);
  }
  async function api(path,body){
    const headers={'X-Commerce-Console':'1'};
    if(token)headers.Authorization='Bearer '+token;
    if(body!==undefined)headers['Content-Type']='application/json';
    const response=await fetch(path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',redirect:'error'});
    if(response.status===401){token=null;clear();}
    if(!response.ok)throw Error('Request failed ('+response.status+'). Check your test session and configuration.');
    return response;
  }
  const json=async(path,body)=>(await api(path,body)).json();
  function clear(){el('access').textContent='Sign in to check access.';el('result').textContent='';el('billing-link').replaceChildren();requestId=null;requestSku=null;}
  async function refresh(){let data=await json('/api/me');el('access').textContent='Pro: '+(data.pro?'active':'not active')+' · Products: '+(data.purchases.join(', ')||'none');}
  function link(value,expected){
    const url=new URL(value);
    if(url.origin!==expected||url.username||url.password)throw Error('Invalid test billing destination');
    const a=document.createElement('a');a.href=url.href;a.textContent='Open Stripe test session in a new tab';a.target='_blank';a.rel='noopener noreferrer';
    el('billing-link').replaceChildren(a);
  }
  function run(id,fn){el(id).addEventListener('click',async()=>{if(busy)return;busy=true;update();el('notice').textContent='Working…';
    try{await fn();el('notice').textContent='Request completed.';}catch(e){el('notice').textContent=e.message;}finally{busy=false;update();}
  });}
  function credentials(){const result={email:el('email').value,password:el('password').value};el('password').value='';return result;}
  run('signup',async()=>{await json('/api/auth/signup',credentials());el('result').textContent='If accepted, confirm the test account in your test inbox.';});
  run('login',async()=>{const result=await json('/api/auth/login',credentials());token=result.token;el('email').value='';await refresh();});
  run('logout',async()=>{try{await json('/api/auth/logout',{});}finally{token=null;clear();}});
  run('checkout',async()=>{const sku=el('sku').value;if(requestSku!==sku||!requestId){requestSku=sku;requestId=crypto.randomUUID();}
    const result=await json('/api/billing/checkout',{sku,requestId});link(result.url,'https://checkout.stripe.com');requestId=null;});
  run('portal',async()=>{const result=await json('/api/billing/portal',{});link(result.url,'https://billing.stripe.com');});
  run('refresh',refresh);
  run('lab',async()=>{el('result').textContent=JSON.stringify(await json('/api/pro/lab'),null,2);});
  run('download',async()=>{const sku=el('sku').value;if(!['memory-workbook','oop-masterclass','python-projects'].includes(sku))throw Error('Choose a digital product');
    const response=await api('/api/downloads/'+sku);const blob=await response.blob();const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=sku+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  update();
})();
