'use strict';
// Unwired server-side adapter for future sandbox integration. No HTTP listener,
// live mode, credentials or entitlement writes. Explicit dependency injection.
const catalog = Object.freeze({
  'pro-monthly': 'subscription',
  'pro-annual': 'subscription',
  'memory-workbook': 'payment',
  'oop-masterclass': 'payment',
  'python-projects': 'payment'
});
function disabled() { throw new Error('Stripe sandbox unavailable'); }

async function createSandboxCheckout({ token, sku, config, verifyIdentity, transport } = {}) {
  if (config?.enabled !== true || config.mode !== 'test' ||
      typeof config.secret !== 'string' || !/^sk_test_[A-Za-z0-9]+$/.test(config.secret)) disabled();
  if (typeof token !== 'string' || !token || typeof verifyIdentity !== 'function' ||
      typeof transport !== 'function') disabled();
  // Provider adapter must verify the token signature, expiry, issuer and audience.
  // Never accept identity from client-provided user ID/email or local storage.
  const identity = await verifyIdentity(token);
  if (!identity || typeof identity.sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(identity.sub)) {
    throw new Error('Authentication required');
  }
  if (!Object.hasOwn(catalog, sku)) throw new Error('Unknown product');
  const price = Object.hasOwn(config.prices || {}, sku) ? config.prices[sku] : null;
  if (typeof price !== 'string' || !/^price_[A-Za-z0-9]+$/.test(price)) disabled();
  // Return URLs are fixed to an isolated local preview, never client-controlled.
  const body = new URLSearchParams({
    mode: catalog[sku],
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    client_reference_id: identity.sub,
    'metadata[sku]': sku,
    success_url: 'http://localhost:4173/pro-preview/account.html?checkout=returned',
    cancel_url: 'http://localhost:4173/pro-preview/account.html'
  });
  const result = await transport('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.secret, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  if (!result?.ok) throw new Error('Sandbox checkout failed');
  const session = await result.json();
  if (session?.livemode !== false || typeof session.id !== 'string' || !session.id.startsWith('cs_test_')) {
    throw new Error('Unexpected checkout response');
  }
  const url = new URL(session.url);
  if (url.origin !== 'https://checkout.stripe.com' || url.username || url.password) throw new Error('Unexpected checkout URL');
  return { id: session.id, url: url.href };
}
module.exports = { createSandboxCheckout, catalog };
