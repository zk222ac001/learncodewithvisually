'use strict';
// Local-only sandbox API. No automatic startup, deployment or provider provisioning.
const http=require('node:http');
const {requireConfig,providers}=require('./providers.cjs');
const {createService,HttpError}=require('./service.cjs');
async function readBody(req,limit=262144){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw new HttpError(413,'Request too large');chunks.push(chunk);}
  return Buffer.concat(chunks);
}
function handler(service){
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
    const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
    try {
      // Prevent DNS rebinding and browser-origin cross-site requests to loopback.
      if(req.headers.host!=='127.0.0.1:4174'||req.headers.origin) throw new HttpError(403,'Local API only');
      const path=new URL(req.url,'http://127.0.0.1:4174').pathname;
      const token=/^Bearer (.+)$/.exec(req.headers.authorization||'')?.[1];
      if(req.method==='GET'&&['/returned','/cancelled'].includes(path))
        return send(200,{notice:'Sandbox navigation only. No entitlement was created by this return.'});
      if(req.method==='POST'&&path==='/api/webhooks/stripe')
        return send(200,await service.webhook(await readBody(req),req.headers['stripe-signature']));
      if(req.method==='GET'&&path==='/api/me') return send(200,await service.me(token));
      if(req.method==='GET'&&path==='/api/pro/lab') return send(200,await service.lab(token));
      if(req.method==='POST'&&path==='/api/billing/checkout'){
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw new HttpError(415,'JSON required');
        let data;try{data=JSON.parse((await readBody(req,4096)).toString());}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'Invalid JSON');}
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
  try{
    const config=requireConfig(process.env);
    const service=createService({provider:providers(config),webhookSecret:config.webhookSecret});
    const server=http.createServer(handler(service));server.requestTimeout=20000;
    server.listen(4174,'127.0.0.1',()=>console.log('Commerce sandbox API: http://127.0.0.1:4174'));
  }catch{console.error('Sandbox startup refused; see Phase 2 runbook.');process.exitCode=1;}
}
module.exports={handler,readBody};
