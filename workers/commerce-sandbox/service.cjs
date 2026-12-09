'use strict';
const crypto=require('node:crypto');
const {SKU,UUID}=require('./providers.cjs');
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
function verifyWebhook(raw,header,secret,now=Date.now()) {
  if (!Buffer.isBuffer(raw)||raw.length>262144||typeof header!=='string'||header.length>4096) throw new HttpError(400,'Invalid signature');
  const fields=header.split(',').map(s=>s.trim().split('='));
  const timestamps=fields.filter(([k])=>k==='t');
  const t=timestamps[0]?.[1];
  if(timestamps.length!==1||!/^\d{1,12}$/.test(t||'')||Math.abs(now/1000-Number(t))>300) throw new HttpError(400,'Invalid signature');
  const digest=crypto.createHmac('sha256',secret).update(t+'.').update(raw).digest();
  const valid=fields.filter(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/i.test(v||'')).some(([,v])=>crypto.timingSafeEqual(digest,Buffer.from(v,'hex')));
  if(!valid) throw new HttpError(400,'Invalid signature');
  let event;try{event=JSON.parse(raw.toString('utf8'));}catch{throw new HttpError(400,'Invalid event');}
  if(event?.livemode!==false||!/^evt_[A-Za-z0-9_]+$/.test(event.id||'')||typeof event.type!=='string') throw new HttpError(400,'Invalid test event');
  return event;
}
function sessionMatches(session,row){
  const items=session?.line_items;
  const line=items?.data?.[0];
  return session?.livemode===false&&session.id===row.session_id&&
    session.client_reference_id===row.user_id&&session.metadata?.sku===row.sku&&
    Object.hasOwn(SKU,row.sku)&&session.mode===SKU[row.sku]&&
    items?.has_more===false&&items.data.length===1&&line.quantity===1&&line.price?.id===row.price_id;
}
function entitled(session,row,now=Date.now()) {
  if (!row.verified||!sessionMatches(session,row)||session.status!=='complete'||session.payment_status!=='paid') return false;
  if (session.mode==='payment') {
    const intent=session.payment_intent, charge=intent?.latest_charge;
    return intent?.livemode===false&&intent.status==='succeeded'&&charge?.livemode===false&&charge.paid===true&&
      charge.refunded===false&&charge.disputed===false&&charge.amount_refunded===0;
  }
  const sub=session.subscription, invoice=sub?.latest_invoice;
  const item=sub?.items?.data?.[0];
  const period=item?.current_period_end ?? sub?.current_period_end;
  return sub?.livemode===false&&sub.status==='active'&&sub.items?.has_more===false&&sub.items.data.length===1&&item?.price?.id===row.price_id&&item.quantity===1&&invoice?.livemode===false&&invoice.status==='paid'&&
    Number.isFinite(period)&&period>now/1000;
}
function createService({provider,webhookSecret,clock=Date.now}){
  async function user(token){
    const id=await provider.identity(token);
    if(!UUID.test(id||'')) throw new HttpError(401,'Authentication required');
    return id;
  }
  async function access(id,sku){
    const rows=await provider.listCheckouts(id);
    if(!Array.isArray(rows)||rows.length>100) throw new HttpError(503,'Account reconciliation required');
    for(const row of rows){
      if(row.user_id!==id||!row.verified||!Object.hasOwn(SKU,row.sku)) continue;
      if(sku==='pro'?SKU[row.sku]!=='subscription':row.sku!==sku) continue;
      if(entitled(await provider.getSession(row.session_id),row,clock())) return true;
    }
    return false;
  }
  function credentials(email,password){
    if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||
      typeof password!=='string'||password.length<12||password.length>128)
      throw new HttpError(400,'Enter a valid test email and password (12–128 characters)');
  }
  return {
    async signup(email,password){
      credentials(email,password);await provider.signup(email,password);
      return {notice:'If registration is accepted, check your test inbox for confirmation.'};
    },
    async login(email,password){
      credentials(email,password);
      const token=await provider.login(email,password);
      if(!token||!UUID.test(await provider.identity(token)||'')) throw new HttpError(401,'Sign-in failed or email not confirmed');
      return {token};
    },
    async logout(token){
      await user(token);
      if(!await provider.logout(token)) throw new HttpError(503,'Provider sign-out unavailable');
      return {signedOut:true};
    },
    async portal(token){
      const id=await user(token),rows=await provider.listCheckouts(id);
      if(!Array.isArray(rows)||rows.length>100) throw new HttpError(503,'Account reconciliation required');
      const customers=new Set();
      for(const row of rows){
        if(row.user_id!==id||!row.verified||!Object.hasOwn(SKU,row.sku)||SKU[row.sku]!=='subscription') continue;
        const session=await provider.getSession(row.session_id);
        if(!sessionMatches(session,row)||session.status!=='complete'||session.subscription?.livemode!==false||
           typeof session.customer!=='string'||!/^cus_[A-Za-z0-9]+$/.test(session.customer)||
           session.subscription.customer!==session.customer) throw new HttpError(503,'Account reconciliation required');
        customers.add(session.customer);
      }
      if(customers.size!==1) throw new HttpError(403,'A single verified subscription customer is required');
      return provider.portal([...customers][0]);
    },
    async checkout(token,sku,requestId){
      const id=await user(token);
      if(typeof sku!=='string'||!Object.hasOwn(SKU,sku)||!UUID.test(requestId||'')) throw new HttpError(400,'Invalid checkout request');
      return provider.checkout(id,sku,requestId);
    },
    async webhook(raw,signature){
      const event=verifyWebhook(raw,signature,webhookSecret,clock());
      if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)) return {received:true};
      const id=event.data?.object?.id;
      if(!/^cs_test_[A-Za-z0-9_]+$/.test(id||'')) throw new HttpError(400,'Invalid checkout');
      const row=await provider.getCheckout(id);
      if(!row) throw new HttpError(503,'Checkout registration not yet available');
      const session=await provider.getSession(id);
      if(!sessionMatches(session,row)) throw new HttpError(400,'Checkout mismatch');
      if(session.status!=='complete'||session.payment_status!=='paid') return {received:true,pending:true};
      // Atomic RPC deduplicates event ID and only marks this known checkout verified.
      // No purchase state is inferred from webhook ordering: access queries current Stripe state.
      await provider.recordVerified(event.id,id);
      return {received:true};
    },
    async me(token){
      const id=await user(token);
      const pro=await access(id,'pro');
      const purchases=[];
      for(const sku of Object.keys(SKU).filter(key=>SKU[key]==='payment')) if(await access(id,sku)) purchases.push(sku);
      return {pro,purchases};
    },
    async lab(token){
      const id=await user(token);
      if(!await access(id,'pro')) throw new HttpError(403,'Pro access required');
      // Publicly inspectable sample scenario, not proprietary content.
      return {title:'Memory lifetime challenge (sandbox sample)',
        code:'int *p = malloc(sizeof *p);\\nif (p) { *p = 42; free(p); p = NULL; }',
        question:'Why set p to NULL after free?',answer:'The assignment prevents accidental reuse through this pointer; aliases still need care.'};
    },
    async download(token,sku){
      const id=await user(token);
      if(!Object.hasOwn(SKU,sku)||SKU[sku]!=='payment') throw new HttpError(404,'Unknown product');
      if(!await access(id,sku)) throw new HttpError(403,'Purchase required');
      return provider.download(sku);
    }
  };
}
module.exports={HttpError,verifyWebhook,sessionMatches,entitled,createService};
