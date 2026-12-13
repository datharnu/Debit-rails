# Shared receivable financing, version 2

The original direct-lender implementation has confirmed full, short and default repayment on Yaci and Preprod, with receipts in `evidence/v2/`. Milestone two adds separately versioned market pools and evidence in `evidence/milestone-2/`. Production and deployment boundaries are listed below.

## Milestone one acceptance record

Milestone one defines the state, encodings, financial priority and executable
reference fixture. Its exit checks cover shared lifetime capacity, append-only
claims, supplier proceeds, holdback, reserve, fees, equal-ranking payouts and
full, short and default outcomes. The parity suite compiles 197 checks in Aiken
and compares them with TypeScript results. Five of those checks cover the three
worked settlements and exact CBOR bytes for a claim and capacity record.
The previously recorded v1 ledger regression tests remain the compatibility gate.
Milestone two adds separately deployed market pools, described below. The original direct-lender deployment remains unchanged.

## Encoding contract

All quantities are integer raw asset units. Times are integer Unix milliseconds.
Hashes and token names are byte strings, represented as lowercase hexadecimal in
TypeScript. Record field order below is part of the script ABI.

| Representation | Constructor | Ordered fields |
| --- | ---: | --- |
| Claim | 0 | id, lender, principal, lender_due, fee_due, recourse |
| Capacity helper | 0 | face, limit, claims |
| Terms | 0 | supplier, digest, face, limit, due |
| Registry state | 0 | used |
| Invoice state | 1 | terms, claims, paid, reserve, closed |
| False / True | 0 / 1 | empty |
| Accept redeemer | 0 | terms |
| Draw redeemer | 1 | claim |
| Pay redeemer | 2 | amount |
| Reserve redeemer | 3 | amount |
| Close redeemer | 4 | empty |

Claim identifiers and payable digests are 32 bytes. Lender and supplier keys are
28 bytes. Lists retain their order. The Capacity helper is the pure accounting
representation. The Invoice state is the full on-chain datum. Buyer, settlement
asset, treasury, registry seed and Settings identity are script parameters.
Existing commitments have immutable terms and claim order. Economic term changes
require a future explicitly versioned protocol transition.

## Identity and capacity

One buyer-approved invoice marker identifies a single spendable capacity state.
The signed terms bind buyer, supplier, settlement asset, face, maturity, treasury,
authenticated Settings identity and maximum gross principal. Every draw consumes this
state and preserves the marker and approved terms. Total lifetime principal
cannot exceed the approved limit, which cannot exceed face. Payments never
reopen invoice capacity. Amendments are future work and must preserve identity and require affected
party authorization. Closed invoices retain their uniqueness record.

At most 32 claims are admitted in this version. Claim IDs are unique and append
order is immutable. Each claim binds a lender key, principal, lender due,
protocol fee and supplier holdback. Pool adapters require an authenticated
source field and source-validator integration. Sum of lender dues and fees
cannot exceed face. Supplier and
capital provider authorize the actual draw. Supplier proceeds equal principal
less holdback. The receipt verifier checks actual direct-lender capital debits.

## Repayment and settlement

Repayments accumulate in invoice escrow up to face. Full payment permits close
before maturity. Short payment or default closes only after maturity. Settlement
has one rank of lender claims. Shortfall consumes pooled supplier holdback,
then the invoice's segregated reserve, then lenders. Protocol fees come only
from buyer cash above aggregate lender due. Supplier receives unused holdback
and post-fee residual. Reserve contributions are dedicated to this invoice. At close unused reserve returns to the buyer, the configured reserve
beneficiary. Contributions from other parties grant no ownership rights.

Distribute lender cash proportionally to contracted lender due. In immutable
claim order, compute floor(total cash * cumulative due / aggregate due), then
subtract the allocation through the previous claim. This conserves every raw
unit and bounds each claim's rounding difference below one unit. Claim loss is
contracted due minus payment, including unpaid financing income. Principal loss
and unpaid income require separate reporting in the ledger implementation.

## Worked fixture

Face is 1,000 and financing capacity is 800 raw units. Lender A advances 500,
holds back 50, and is owed 510. Lender B advances 300, holds back 30, and is owed
306. Fees total 8 and reserve is 40. Supplier receives 720 at financing.

With buyer payment 600, holdback loss is 80 and reserve loss is 40. Lenders
receive 720, allocated 450 to A and 270 to B. Their losses are 60 and 36.
Supplier and protocol receive zero at close. With full payment 1,000, lenders
receive 816, fees receive 8, supplier receives 256, and reserve retains 40.
With default, lenders receive 120 and lose 696 in total.

## Required ledger proof

Two competing draws reference the same capacity output. Only one can confirm.
Rebuild the losing draw from the new state and reject it if it exceeds residual
capacity. A control draw within residual capacity must succeed. Prove exact
asset balance, marker continuity, immutable old claims, authorized payouts,
time boundaries, freeze behavior and settlement finality with actual validators.
The reference model does not establish these transaction properties.

## Adopted engineering decisions

Draws on the same invoice serialize through its capacity UTxO. Independent
invoices can proceed concurrently unless they share a cash or exposure input.
The ledger race demonstration must cover both cases and record rebuilds.

The auction orders funded bids by lowest rate and then a fixed committed tie
break. Asset, maturity, fees, recourse and holdback must match before comparing
rates. Settlement, refunds, bounded partial fills and expiry need explicit tests.

Dispute resolution will compose a ContractsLibrary DAO poll with the invoice
state. The design must specify voter eligibility, conflicts, quorum, deadline,
failed-vote fallback and the exact funds affected before deployment. Vesting
release remains an evaluated extension requiring an agreed staged-release use.

Allocation properties must cover 1 through 32 lenders, extreme integers, tiny
payments, conservation, nonnegative losses and proportional rounding error below
one raw unit. Claim order determines dust ownership. Model parity must compare
Aiken with the TypeScript reference using the same generated vectors.

## Implementation checkpoint

Pure Aiken capacity and claim append rules now mirror the TypeScript model.
The parity test compiles 160 allocation examples for 1–32 lenders and 32
claim-append transitions in a temporary Aiken project, comparing all 192 with
TypeScript-computed results. Three settlement vectors and two exact CBOR
comparisons bring the total to 197. The spending validator uses the Aiken transitions.
Authorization, marker continuity, funding, settlement and ledger races have
validator tests and confirmed transaction evidence.

## Transaction interface

The seed-parameterized receivable script mints a registry marker and buyer-scoped
invoice markers. Acceptance consumes the registry, preserves its lifetime list,
and issues one empty invoice. Uniqueness is scoped to that registry policy.
Each draw appends one fixed claim, requires supplier and direct-lender signatures,
pays the tagged supplier output and increases escrow by the exact holdback.
The registry and invoice each admit one input from their script per transaction.
Payments and reserve contributions consume only the affected invoice. A payment
disables further draws. Close retains a terminal marker and immutable history,
pays each lender directly, pays fees and supplier residual, and returns unused
reserve to the buyer. No terminal transition is supported.

The direct-lender implementation bypasses v1 pools. Existing pools cannot
authenticate v2 claims and require a later adapter. Claims represent contractual
lender amounts; their rates and fees are explicitly supplier-signed in each draw.
The 32-claim accounting bound is not a measured maximum close transaction size.

## Reproduce Phase 1

Use Node 22, Aiken 1.1.24 and the pinned dependencies. From the repository root,
run `just build`, then `just test-on-chain`. The standard strict Yaci gate
(`CARDANO_INIT_REQUIRE_DEVNET=1 just test`) includes the v2 integration test.
The model parity test compiles allocation and claim-append vectors in a temporary
Aiken project. The core tests generate 3,200 portfolios, and the Aiken suite
adds generated conservation and proportional fairness properties.

Run `just v2-preprod-replay` with the existing three Preprod test-wallet variables
and a working loopback provider proxy. The second lender uses account 1 of the
financier mnemonic. Both accounts are controlled by this test runner. Four
distinct payment credentials demonstrate signature separation.

`just v2-verify-receipts` independently reads all three public lifecycle receipts
from `evidence/v2/preprod.jsonl`. Override `PREPROD_RECEIPTS_API` to select a
compatible independent provider proxy. Verification checks network, exact
lender capital debits, invoice lineage, supplier proceeds, holdback backing,
terminal state, lender payouts, fees, reserve and supplier residual.

The replay appends a receipt only after verification. An interrupted replay must
be inspected before restarting. `V2_RESUME_MANIFEST` reuses the recorded registry
and skips completed scenarios. A new `V2_ATTEMPT` creates fresh payable identities
for remaining scenarios and must only be used after checking outstanding state.
The recovery record documents the expired, unfunded prior invoice. Terminal
records and expired accepted invoices retain their minimum ADA.

## Deployment boundaries

Phase 1 uses direct lender wallets. v1 pooled liquidity remains a separate
financing path. An adapter from v1 pools to v2 receivable claims remains future
work. Verification covers test assets. Legal assignment, document authenticity
and identity beyond signing-key control retain the existing external assumptions.
The accounting model admits up to 32 claims, while the ledger lifecycle proof
uses two lenders. Maximum-size draw and settlement budgets require measurement
before exposing the full bound to users.

## Reserve and terminal-state limitations

An unfunded invoice cannot close under this deployment. Reserve contributed
before its first draw therefore remains locked if the invoice expires unfunded.
Only contribute reserve once financing is arranged. This deployment has no
cancellation or expiry refund for accepted invoices. These restrictions apply
to the testnet contracts and must be addressed before production use.

Reported lender loss is the unpaid contracted claim, including financing income.
The fixture's 96,000 short-payment loss includes 16,000 of unpaid financing
income and 80,000 of principal shortfall in aggregate.

## Verified concurrency and recovery

The Preprod independent-invoice draws were built against different invoice
outputs and submitted concurrently. Their confirmed transaction hashes are
`0e2082732d8b59ef4456c6f6d7ec844f9aedc4ecb2d7c9cc194f6f886e92027c` and
`1cc4d83f8a9cb592b2d4a93692eae4fb34931ae910808356c89aa0e02a9c654c`.

The same-invoice race submits two signed draws together. Both submissions were
accepted by the endpoint, and only transaction
`31a26ee9cc742a54bacca895bb7014fccfa500c9248d7153a7d5aefd7f093baf`
confirmed as the marker's successor. The one funded claim consumes all 300,000
raw units of capacity. A rebuilt losing draw rejects. The winner repays and
settles in `877cc09669116515a05de3baec8c6986c8cd0e88772ef0d3aa0ac4dd33414990`.

Preprod testing exposed inconsistent address-index snapshots and a delay
between transaction metadata and output indexing. The race/recovery path now
waits for outputs by confirmed transaction hash and retains that exact output
for its next action. The earlier financed attempt was repaid and settled in
`9dda6f290d289c783f0aa627e2ad102132ef7693362f74b597657460b6321c23`.
`V2_RACE_ONLY=1` runs the final race against a fresh `V2_ATTEMPT` namespace or
recovers an existing funded race before rerunning.

## Milestone two pool integration

Pool-funded claims use a new receivable-market validator deployment. The original
direct-lender validator and v1 pool deployments retain their existing encoding.
A market pool reuses the v1 idle-only deposits/redemptions, share arithmetic,
utilization curve, authenticated credit Settings, exposure cap and freeze authority.
Each pool has one outstanding receivable claim, with capital and shares tracked
in its marker output. Two independent pools may fund the same invoice.

A pooled claim identifies its beneficiary with byte 01 followed by the 28-byte
pool script hash. Direct claims retain a 28-byte key hash. Draw consumes the
invoice and authenticated pool output together, derives the pool quote on-chain,
and appends a claim under the invoice's aggregate capacity. The supplier signs.
The claim ID is Blake2b-256(pool policy concatenated with invoice marker).

Settlement pays pooled claims into tagged receipts at the pool script. Collection
consumes the pool marker and its receipt, references the terminal invoice and
recomputes the exact claim allocation before crediting available pool cash.
Zero-payment claims require terminal evidence and have no cash receipt. Deposits
and redemptions resume after collection. An unmarked receipt can only be consumed
with its authentic pool marker and the matching collection action.

Existing v1 capital can enter the new deployment through lender-authorized
redemption from an idle v1 pool followed by deposit into a market pool. Active
v1 loans finish through their original validator. Reference scripts are published
for the composed draw and collection transactions.

## Milestone two verification

`ReceivablePool` exposes initialization, deposits, withdrawals, draw, collection and freeze/resume. `just pool-preprod-replay` runs full, short and default repayment, a simultaneous same-invoice capacity race, and concurrent independent invoices. Each pool is collected and all LP shares are redeemed after each scenario. `just pool-verify-receipts` reads the public journal and independently checks source cash, claim append, capacity, supplier proceeds, settlement allocations, tagged receipts, collection and LP share redemptions from confirmed transactions.

The receipt verifier does not independently reconstruct historical pricing time. The pool validator enforces quotes, and 32 generated partial-advance quote cases compare compiled Aiken with TypeScript, bringing the parity suite to 229 cases. The simultaneous losing submission is recorded in the journal; confirmed lineage proves the single winning spend. No global throughput result is claimed.

Setup recovery only reuses authenticated, empty deployed pools. The runner reads fresh fee UTxOs and excludes confirmed spends to tolerate provider index lag. An interruption after financing requires inspecting and completing the outstanding loan before restarting. Public journals include signed transaction bytes for diagnosis; wallet secrets are never included.

## Expiry recovery version

A separately deployed `receivable_recovery` validator appends redeemer 5, Expire, to the market ABI. It permits permissionless expiry strictly after maturity only for an open invoice with no claims and zero buyer payments. It returns the entire dedicated reserve to the configured buyer using the invoice-bound role-4 payout tag, preserves the marker and minimum ADA in a terminal invoice, and preserves all terms/history. No draw or repeat expiry can consume that terminal state. Reserve contributions were dedicated to the buyer beneficiary at contribution time. Existing direct and market deployments cannot use this action and retain their documented limitation. This is reserve recovery, not an ADA or contributor refund or early cancellation.
