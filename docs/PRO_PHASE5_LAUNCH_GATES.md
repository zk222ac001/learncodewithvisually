# Phase 5 — local integration console and commercial launch gates

## Status: NO-GO for production
Phase 5 extends the credential-free, disabled-by-default sandbox. The account
interface in pro-preview remains a mock. The new console is served only by
the local Node API at http://127.0.0.1:4174/console; it refuses to operate on
other origins. It does not collect real learner data or actual card details.

### Implemented
- Server-side Supabase test registration, password login and local sign-out.
  The access token stays in page memory; signup and refresh tokens are not
  returned. The server verifies confirmed non-anonymous identity on sign-in
  and protected requests. Reloading requires another login. The provider's
  access token may remain valid until expiry after logout, so use short-lived
  test tokens; no persistent refresh or production sessions are implemented.
- Five Stripe test prices checked at startup for active status, currency, amount,
  one-time vs recurring type and billing interval. Checkout still uses the fixed
  server-side SKU mapping and verified user, never client-specified prices.
- Local console starts test checkout in an explicitly opened new tab; refresh
  accesses server-verified entitlements, sample lab and private ZIP routes.
  Return URLs do not confer access.
- Customer portal for a single verified subscription customer; no client-supplied
  customer ID is accepted. Multiple customer IDs require manual reconciliation.
  Canceled subscriptions can still open the portal; expired/failed subscriptions
  cannot use the premium lab. Portal configuration needs real sandbox verification.
- Exact loopback host and origin checks, no CORS, custom request header, no-store,
  restrictive CSP, noindex header, bounded bodies/downloads, rate limits in one
  local process. Provider webhooks retain raw signature verification.

## Owner-authorized integration procedure
1. Approve a dedicated disposable Supabase project and isolated Stripe sandbox.
   Confirm no real learners or payment data. Enable email confirmation,
   configure localhost redirect URL and test inbox, short token lifetime and
   provider abuse settings. Never commit or share credentials in chat.
2. Apply database/commerce/001_sandbox.sql in the dedicated test project only.
   Create private commerce-private bucket, upload synthetic ZIP fixtures with
   names memory-workbook.zip, oop-masterclass.zip and python-projects.zip.
   Confirm anonymous and other authenticated users cannot access objects.
3. Create five active EUR Stripe sandbox prices: 9.99/month, 89.99/year,
   9.99/9.99/9.99 one-time. Configure the sandbox customer portal and cancellation
   behavior. Verify taxes, product identity and actual API version/configuration.
   These amounts are proposed prices, not approval of live pricing.
4. Set the example environment variables only in your local process.
   Run node workers/commerce-sandbox/server.cjs and open the local console.
   Startup refuses disabled configuration, live credentials or wrong prices.
5. In another terminal, authorize Stripe CLI in test mode and forward
   checkout.session.completed and checkout.session.async_payment_succeeded
   to the local webhook endpoint per the Phase 2 runbook.
6. Use only test cards, test email and invented test data. Exercise register,
   confirm, login, checkout, webhook, refresh, protected lab, private download,
   portal cancellation, duplicate event and failed/refunded payment.
   Test two separate users, offline providers and malformed requests.
   Record actual provider results without secrets. Remove disposable test data
   afterward with owner approval. Do not treat mock tests as provider certification.

## Remaining release blockers (must be resolved before real sales)
- Actual end-to-end testing against approved real test projects, API version
  compatibility and Stripe webhook delivery. Full subscription invoice payment,
  refund/dispute handling and renewal reconciliation remain incomplete; paid
  invoice status alone does not establish that its payment was not refunded.
  Implement fail-closed reconciliation and idempotent retry/monitoring.
- Full commercial product bundles in private storage, confirmed rights/license
  appropriate for sale; the public repository is MIT-licensed. Never gate existing
  free resources or upload proprietary paid assets to this public repository.
- Production hosting and TLS; secure server sessions/refresh, password recovery,
  distributed limits, CSRF and account recovery, least privilege, backups,
  observability and operational incident response. Review secure deployment
  independently rather than exposing the loopback sandbox on the internet.
- Owner and qualified reviewer must establish business registration, tax/VAT,
  consumer disclosures and withdrawal/cancellation/refund process; review privacy
  legal bases, processor contracts/regions, age considerations, retention and
  access/deletion/export procedure across Stripe, Supabase and hosting. The
  sandbox has no production GDPR export or deletion automation.
- AdSense remains on hold per Phase 4. No live payments, advertising, deployment,
  provider configuration, or real credential handling is authorized by this PR.

References:
https://supabase.com/docs/reference/javascript/auth-signup
https://supabase.com/docs/reference/javascript/auth-signinwithpassword
https://docs.stripe.com/api/customer_portal/sessions/create
https://docs.stripe.com/webhooks/signature
