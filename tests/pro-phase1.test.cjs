const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const baseline = require('./fixtures/free-content-baseline.json');
const { createSandboxCheckout, catalog } = require('../workers/commerce-preview/checkout.cjs');
test('all original free content bytes are preserved, excluding explicit SEO additions', () => {
  assert.ok(baseline.length > 50);
  for (const {path: file, sha} of baseline) {
    let bytes = read(file);
    // Phase 4 permits only these specific discovery additions; all original bytes remain protected.
    if (file === 'index.html') bytes = Buffer.from(bytes.toString().replace("<section class=\"seo-paths\" aria-labelledby=\"debug-workshops-heading\"><h2 id=\"debug-workshops-heading\">Free debugging and testing workshops</h2><p>Trace a C heap allocation or test Python boundary conditions with worked examples and practice questions.</p><p><a href=\"/c-memory-debugging.html\">C memory debugging workshop</a> \u00b7 <a href=\"/python-boundary-testing.html\">Python boundary testing workshop</a></p></section>\n", ''));
    if (file === 'sitemap.xml') bytes = Buffer.from(bytes.toString().replace('  <url><loc>https://learncodevisually.com/c-memory-debugging.html</loc></url>\n  <url><loc>https://learncodevisually.com/python-boundary-testing.html</loc></url>\n', ''));
    const digest = crypto.createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
    assert.equal(digest, sha, file);
  }
});
test('all preview pages are noindex, clearly non-live and link back to free education', () => {
  for (const file of ['pro','pricing','store','account']) {
    const html = read('pro-preview/' + file + '.html').toString();
    assert.match(html, /noindex,nofollow/);
    assert.match(html, /no real accounts, subscriptions, payments or advertisements/);
    assert.match(html, /href="\.\.\/index.html"/);
    assert.doesNotMatch(html, /<script[^>]+src="https?:|<input|<form/);
    for (const [, href] of html.matchAll(/href="([^"#?]+)(?:\?[^"]*)?"/g)) {
      assert.ok(fs.existsSync(path.resolve(root,'pro-preview',href)), href);
    }
  }
  const script = read('pro-preview/account.js').toString();
  assert.doesNotMatch(script, /\b(fetch|XMLHttpRequest|localStorage|sessionStorage|document\.cookie)\b/);
  assert.match(script, /No payment, Stripe request or entitlement was created/);
});
const fixture = () => ({
  token: 'fictional-token',
  sku: 'pro-monthly',
  config: { enabled: true, mode: 'test', secret: 'sk_test_FAKE', prices: {'pro-monthly':'price_TEST', 'memory-workbook':'price_WORKBOOK'} },
  verifyIdentity: async () => ({sub:'fictional-user'}),
  transport: async () => { throw new Error('Unexpected outbound call'); }
});
test('sandbox adapter fails closed with no configuration, live credentials, or missing auth', async () => {
  await assert.rejects(createSandboxCheckout(), /unavailable/);
  for (const change of [{enabled:false},{mode:'live'},{secret:'sk_live_FAKE'}]) {
    const f = fixture(); Object.assign(f.config,change);
    await assert.rejects(createSandboxCheckout(f), /unavailable/);
  }
  const f = fixture(); f.verifyIdentity = async () => null;
  await assert.rejects(createSandboxCheckout(f), /Authentication required/);
  const bad = fixture(); bad.sku = 'constructor';
  await assert.rejects(createSandboxCheckout(bad), /Unknown product/);
  const unset = fixture(); unset.sku = 'pro-annual';
  await assert.rejects(createSandboxCheckout(unset), /unavailable/);
});
test('checkout uses verified server identity, fixed price, test response and correct modes', async () => {
  for (const sku of ['pro-monthly','memory-workbook']) {
    const f=fixture(); f.sku=sku;
    f.transport=async (url,options)=>{
      assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');
      const body=new URLSearchParams(options.body);
      assert.equal(body.get('mode'),catalog[sku]);
      assert.equal(body.get('line_items[0][price]'),f.config.prices[sku]);
      assert.equal(body.get('client_reference_id'),'fictional-user');
      assert.equal(body.get('line_items[0][quantity]'),'1');
      return {ok:true,json:async()=>({livemode:false,id:'cs_test_FAKE',url:'https://checkout.stripe.com/c/pay/cs_test_FAKE'})};
    };
    assert.equal((await createSandboxCheckout(f)).id,'cs_test_FAKE');
  }
});
test('rejects live session or off-origin redirect even in test config', async () => {
  for (const data of [
    {livemode:true,id:'cs_test_FAKE',url:'https://checkout.stripe.com/'},
    {livemode:false,id:'cs_test_FAKE',url:'https://example.com/'}
  ]) {
    const f=fixture(); f.transport=async()=>({ok:true,json:async()=>data});
    await assert.rejects(createSandboxCheckout(f), /Unexpected checkout/);
  }
});
test('account demo only updates transient UI; invalid plan or checkout return cannot simulate purchase', () => {
  const vm = require('node:vm');
  const source = read('pro-preview/account.js').toString();
  function load(search) {
    const ids = ['identity','selection','sign-in','sign-out','checkout','result'];
    const elements = Object.fromEntries(ids.map(id => [id, {
      textContent:'',disabled:false,addEventListener(type,fn){this[type]=fn;}
    }]));
    vm.runInNewContext(source,{
      URLSearchParams, location:{search},
      document:{getElementById:id=>elements[id]}
    });
    return elements;
  }
  const demo = load('?plan=pro-monthly');
  assert.equal(demo.checkout.disabled,true);
  demo['sign-in'].click();
  assert.equal(demo.checkout.disabled,false);
  demo.checkout.click();
  assert.match(demo.result.textContent,/No payment, Stripe request or entitlement/);
  demo['sign-out'].click();
  assert.equal(demo.checkout.disabled,true);
  const reopened = load('?plan=constructor&checkout=returned');
  reopened['sign-in'].click();
  assert.equal(reopened.checkout.disabled,true);
  assert.equal(reopened.selection.textContent,'No valid selection');
});
