# LearnCodeVisually Pro: Phase 1 (development only)

Run `npm run serve` and open http://127.0.0.1:4173/pro-preview/pro.html.
The four isolated English-only preview pages are intentionally not linked from the
public course or sitemap. Every existing HTML/JS/CSS resource and the AI Worker,
ads.txt, robots.txt and sitemap are protected by a byte-for-byte regression baseline.

Pricing and products are proposals only. The account flow uses a fictional
in-memory learner, no personal data, no credentials, no persistent session, and no
provider requests. A checkout simulation cannot grant entitlements. No commercial
products or premium educational assets have been published.

## Server-side integration boundary
`workers/commerce-preview/checkout.cjs` is a test-only Stripe Checkout adapter,
not a deployed Worker or production API. It requires explicit enablement, a test
secret supplied at runtime, server-controlled catalog price IDs, an injected
verified-identity provider and an injected HTTP transport. Live mode and live
responses are refused; tests use fictional inputs and mocked transport. There
is no client binding, route, deployment config, provider account or webhook.
Never include a secret in this repository or frontend.

## Future authentication and payment integration
1. Verify commercially suitable hosting and keep free routes public.
2. Provision isolated test Supabase Auth/PostgreSQL and Stripe sandbox accounts
   only with owner approval. Implement server verification of JWT signature,
   issuer, audience, expiry and subject; use secure session handling, CSRF
   protections as appropriate, rate limits and authorization on every API.
3. Map internal account IDs to Stripe customers on the server. Create catalog
   price IDs in sandbox. Use hosted Checkout, with fixed approved return URLs.
4. Implement signed raw-body webhook verification; unique event IDs and atomic
   fulfillment; reconcile out-of-order events against current Stripe state.
   Never grant access based on checkout return or browser state. Handle delayed
   payment, renewals, failures, cancellation, refunds and disputes.
5. Add server-owned subscriptions, purchases, entitlements and private storage.
   Check ownership on downloads; do not put paid payloads in the public repo.
6. Implement account export/deletion and retention, terms, cancellation,
   privacy, consent, tax and commercial rights review before launch.
7. Test complete sandbox lifecycle independently; owner reviews hosting, legal
   and security requirements before any deployment or live payment configuration.

No ads, analytics or live payment settings are changed. Do not merge or deploy
this preview without the owner's explicit approval.

## Tests
`node --test tests/pro-phase1.test.cjs`
`npx playwright test tests/browser/pro-phase1.spec.cjs`
Existing PR workflows run the complete Node and Chromium suites.
The immutable baseline is intentional: any future free-content change requires
reviewing its impact and explicitly updating the relevant baseline entries.
