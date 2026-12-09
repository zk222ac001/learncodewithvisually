'use strict';
// Local-only sandbox API. No automatic startup, deployment or provider provisioning.
const http=require('node:http');
const fs=require('node:fs');
const pathUtil=require('node:path');
const {requireConfig,providers}=require('./providers.cjs');
const {createService,HttpError}=require('./service.cjs');
async function readBody(req,limit=262144){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw new HttpError(413,'Request too large');chunks.push(chunk);}
  return Buffer.concat(chunks);
}
const origin='http://127.0.0.1:4174';
const assets=Object.freeze({
  '/console':['console.html','text/html; charset=utf-8'],
  '/console.js':['console.js','text/javascript; charset=utf-8'],
  '/console.css':['console.css','text/css; charset=utf-8']
});
function handler(service,{clock=Date.now}={}){
  // Local process-wide limits; not a production distributed abuse-control system.
  let start=clock(),authCount=0,apiCount=0;
  function limit(auth){
    if(clock()-start>=60000){start=clock();authCount=0;apiCount=0;}
    if(++apiCount>90||(auth&&++authCount>6))throw new HttpError(429,'Local sandbox rate limit; wait one minute');
  }
  async function json(req){
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw new HttpError(415,'JSON required');
    try{return JSON.parse((await readBody(req,4096)).toString());}
    catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'Invalid JSON');}
  }
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
    const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
    try {
      // Reject DNS rebinding and cross-origin browser requests to loopback.
      if(req.headers.host!=='127.0.0.1:4174'||(req.headers.origin&&req.headers.origin!==origin)) throw new HttpError(403,'Local API only');
      const target=new URL(req.url,origin);
      if(target.origin!==origin)throw new HttpError(403,'Local API only');
      const path=target.pathname;
      if(req.method==='GET'&&Object.hasOwn(assets,path)){
        const [file,type]=assets[path];
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
        res.writeHead(200,{'Content-Type':type});return res.end(fs.readFileSync(pathUtil.join(__dirname,file)));
      }
      const token=/^Bearer (.+)$/.exec(req.headers.authorization||'')?.[1];
      if(req.method==='GET'&&['/returned','/cancelled'].includes(path))
        return send(200,{notice:'Sandbox navigation only. No entitlement was created by this return.'});
      if(req.method==='POST'&&path==='/api/webhooks/stripe'){
        if(req.headers.origin) throw new HttpError(403,'Webhook requires provider request');
        return send(200,await service.webhook(await readBody(req),req.headers['stripe-signature']));
      }
      if(path.startsWith('/api/')){
        if(req.headers.origin&&req.headers['x-commerce-console']!=='1')throw new HttpError(403,'Console request required');
        limit(path.startsWith('/api/auth/'));
      }
      if(req.method==='POST'&&['/api/auth/signup','/api/auth/login','/api/auth/logout','/api/billing/portal'].includes(path)){
        if(req.headers.origin!==origin||req.headers['x-commerce-console']!=='1')throw new HttpError(403,'Local console required');
        const data=await json(req);
        if(path==='/api/auth/signup')return send(200,await service.signup(data?.email,data?.password));
        if(path==='/api/auth/login')return send(200,await service.login(data?.email,data?.password));
        if(path==='/api/auth/logout')return send(200,await service.logout(token));
        return send(200,await service.portal(token));
      }
      if(req.method==='GET'&&path==='/api/me') return send(200,await service.me(token));
      if(req.method==='GET'&&path==='/api/pro/lab') return send(200,await service.lab(token));
      if(req.method==='POST'&&path==='/api/billing/checkout'){
        const data=await json(req);
        return send(200,await service.checkout(token,data?.sku,data?.requestId));
      }
      const download=/^\/api\/downloads\/([a-z-]+)$/.exec(path);
      if(req.method==='GET'&&download){
        const file=await service.download(token,download[1]);
        // Only a private fixed object selected after entitlement checks.
        const max=20*1024*1024; const parts=[]; let total=0;
        for await(const part of file.body){total+=part.length;if(total>max)throw new HttpError(413,'Download too large');parts.push(Buffer.from(part));}
        res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="'+download[1]+'.zip"'});
        return res.end(Buffer.concat(parts));
      }
      return send(404,{error:'Not found'});
    }catch(error){if(!res.headersSent)send(error instanceof HttpError?error.status:503,{error:error instanceof HttpError?error.message:'Sandbox provider unavailable'});else res.destroy();}
  };
}
if(require.main===module){
  (async()=>{try{
    const config=requireConfig(process.env);
    const provider=providers(config);
    await provider.validatePrices();
    const service=createService({provider,webhookSecret:config.webhookSecret});
    const server=http.createServer(handler(service));server.requestTimeout=20000;
    server.listen(4174,'127.0.0.1',()=>console.log('Commerce sandbox API: http://127.0.0.1:4174'));
  }catch{console.error('Sandbox startup refused; see Phase 5 runbook.');process.exitCode=1;}})();
}
module.exports={handler,readBody};
