# Phase 2 — isolated commerce sandbox

This is a credential-free implementation of a loopback-only test API, a
Supabase authentication adapter, database migration, Stripe Checkout and signed
webhook fulfillment, dynamic entitlement checks, one sample advanced lab and
private download delivery. It is not a production-ready commercial service.
Phase 1 pages remain an intentionally fictional UI with no network calls.
Existing free site files are unchanged.

## Before external setup (owner approval required)

Confirm a **dedicated disposable Supabase project** and a **Stripe sandbox**,
separate from any production account, and commercially suitable eventual hosting.
Never point this code at real learner data or actual billing.
Do not place keys in public files, browser JavaScript, GitHub or the chat.
No account, price, storage bucket, webhook endpoint or deployment is created by
this PR. For webhook verification see https://docs.stripe.com/webhooks/signature;
for authentication see https://supabase.com/docs/reference/javascript/auth-getuser.

After authorization, apply database/commerce/001_sandbox.sql to the test project
only; create a private (not public) bucket called commerce-private with small
synthetic ZIP fixtures named by the three product SKUs. Confirm no authenticated
or anonymous storage policies expose the objects. Create five distinct sandbox
prices in Stripe (monthly, annual and one-time prices); verify currency, amounts,
intervals and test mode in Stripe before configuring them. Use a legacy service
role JWT for this REST adapter, stored as a server-only secret, plus a project
public key and test account with verified email. Provider configuration cannot
itself prove a Supabase project contains no real users.

Start locally only, using the example environment variable names (never commit
a populated file). With explicit sandbox enablement and all runtime secrets:

    node workers/commerce-sandbox/server.cjs

The API refuses startup if disabled or Stripe key is not a test secret; Stripe
responses must explicitly be non-live. It binds to 127.0.0.1, rejects browser
Origin requests and unexpected Host headers. Use a local test Supabase access
token via Authorization: Bearer, obtained through the test project's normal
authentication flow; do not paste it into chat or public preview pages.
Use a UUID requestId, a server allowlisted SKU and POST JSON to
/api/billing/checkout; reuse the requestId for a retry of the same purchase.
The response URL is a hosted Stripe test checkout; never use real payment details.
Forward checkout.session.completed and checkout.session.async_payment_succeeded
using a local Stripe CLI sandbox listener after explicit owner authorization.
The webhook verifies the raw HMAC, five-minute tolerance and test-mode flag,
then fetches the canonical session, verifies its registration, item and payment.
Event registration and verification occur atomically via an idempotent RPC.

GET /api/me reports dynamic access, GET /api/pro/lab returns a public-source
sample only for an authorized test subscription, GET /api/downloads/:sku returns
a synthetic private ZIP for an entitled buyer. Checkout success/cancel navigation
does not grant access. Subscription access checks current active status, paid
latest invoice and expiration on each request; purchase access checks successful
intent and charge, no refunds or disputes. Missing providers fail closed.

## Release blockers (not implemented or certified)

- Run actual Supabase/Postgres and Stripe test-mode integration with approved
  accounts, confirm schema and storage policies, API-version compatibility,
  price validation, webhook retries, duplicate client requests and full lifecycle.
- Subscription refund/dispute handling and renewal reconciliation need explicit
  invoice-payment checks, event processing, customer portal/cancellation, recovery
  and a documented dunning policy. Current subscription check is intentionally
  limited to test-mode active/paid status; do not ship it to customers.
- Add production-grade JWT/session UI, password recovery, account export/deletion,
  rate limits, secure transport, restricted service role, audit monitoring, backup
  restore, webhook queue/replay, and bounded provider request fan-out. The current
  API rejects accounts with more than 100 verified checkouts for review.
- Review provider DPAs, regions, transfer safeguards and actual logging/retention.
  Define deletion/export and accounting retention before collecting learner data.
  Collect only necessary identity, checkout and event IDs; no card information
  or student code is stored. Provide clear prices including applicable tax,
  consumer withdrawal, cancellation/refund, commercial rights and terms.
- Keep premium proprietary assets in private storage/repository. The sample lab
  is intentionally not secret or a finished commercial product.
- No changes to the existing free site, AI service, advertising or deployment.
  Do not merge/deploy/configure live products without owner approval.

## Tests

    node --test tests/commerce-phase2.test.cjs
    npm test

The test suite injects fictional providers; no external calls or actual purchases.

## Phase 5 follow-up

See [PRO_PHASE5_LAUNCH_GATES.md](PRO_PHASE5_LAUNCH_GATES.md) for the local console, price preflight and updated launch gates. Phase 2 limitations above are historical; live integration remains unverified.
