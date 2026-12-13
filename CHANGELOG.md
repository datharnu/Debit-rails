# Changelog

## 12 December 2026

- Generated the initial Cardano repository with cardano-init and ContractsLibrary.
- Added the InvoiceFlow payable registry, buyer authorization and bilateral advance path, MeshJS bindings, and a Demeter Preprod browser console.

- 12 December 2026 — Added pooled TEST_USD draws, recourse and reserve escrow, settlement and default, delayed credit Settings, registered freeze authority, four ledger replays, role actions, security regressions and the business example. The first complete replay used Yaci.
- 12 December 2026 — Local devnet validation complete: all 4 InvoiceFlow scenarios (full, partial, default, single-lender) pass with exact expected vs actual payouts. Supplier, buyer, lender and admin views include a settlement explainer.
- Verified the complete local gate from a clean checkout and added an explicit browser Preprod genesis check before wallet authorization and signing.

- Added paired deposit tests for the 32-lender limit. Aiken passed 48 unit tests and three 500-sample properties (1,548 checks, zero warnings).

- Added a submission gate, reproducible unit economics, a hosted demo script, and the final form draft. The gate requires a complete public receipt set.

- Completed four Preprod receipts through first lender redemption and added public transaction and policy tables.

## 13 December 2026

- Added a guided judge homepage, wallet chooser, transaction confirmation progress and responsive ledger layout.
- Polished submission evidence, buyer acceptance incentives, the security roadmap, library composition references and local upstream issue drafts. Kept the reverse auction outside the submitted core.

## 13 December 2026 — Phase 1 v2 financing

- Added a buyer-scoped v2 registry and shared receivable capacity, direct lender
  claims, repayment escrow and equal-ranking settlement with recourse and reserve.
- Added Mesh builders, generated model comparisons and adversarial validator tests.
- Added ledger replay coverage for competing draws and independent invoices, and
  read-only receipt verification. Public proof status is in `spec/receivable-v2.md`.

### Milestone one completion

- Specified the versioned datum/redeemer field order and milestone exit checks.
- Extended Aiken/TypeScript parity to all three worked settlements and exact
  claim/capacity CBOR, bringing the compiled comparison suite to 197 cases.

## 13 December 2026 — Milestone 2 market pools

- Added separately versioned market and liquidity-pool validators, atomic partial advances under shared invoice capacity, on-chain pool quotes, authenticated settlement receipts and collection.
- Added pool SDK/replays, independent receipt verification, LP redemption proofs, pricing parity and adversarial validator tests. Existing v1 and direct-lender deployments remain reproducible.

## Judge readiness and expiry recovery

- Added a recorded two-pool frontend walkthrough, independent browser receipt verification, current-state lookup and connected-wallet operator controls with pending-attempt recovery.
- Added a separate expiry-recovery validator and SDK action; confirmed the 40,000-unit dedicated reserve refund on Preprod without changing existing validator hashes.
- Added web typechecking to CI and kept Phases 3/4 and proposed DAO/vesting integrations labeled as unbuilt roadmap.

## Submission evidence audit

- Made the hosted v2 entry point and the v1/v2/recovery deployment map explicit; corrected stale property-count and local-only wording.
- Added a disjoint measured-results table, signed Preprod size/fee/redeemer-budget read-back, and the confirmed shared-capacity race in the README.
- Added five isolated security mutation checks and a tested read-only redeemer route for reproducing ledger costs. Kept funded auction, DAO disputes and vesting as unimplemented scope.
