# Business proposition

**Beachhead hypothesis.** A Lagos distributor approves repeat suppliers’ invoices in one payables system. An existing financing partner can underwrite that buyer and obtain a payment direction. The supplier wants spendable proceeds today. The buyer wants to retain its agreed payment date. The lender needs an enforceable collection route, a cap and a clear loss allocation. The pilot needs all three parties. Nigerian receivables discounting is an existing service category. Customer adoption, legal assignment, local conversion and willingness to pay InvoiceFlow are unverified. [Stanbic IBTC trade finance](https://www.stanbicibtcbank.com/nigeriabank/corporate-and-investment/transaction-banking/trade-finance) · [IFC supply chain finance guide](https://www.ifc.org/content/dam/ifc/doc/mgrt/scf-knowledge-guide-final.pdf)

## Why a buyer would sign acceptance

The buyer's proposed incentive is to give repeat suppliers access to earlier payment while retaining the agreed invoice due date. A signed acceptance lets the financing partner distinguish an approved payable from a supplier's unsupported request, and binds the buyer, supplier, amount, advance, maturity and designated pool to one on-chain record. The pool cannot finance an invoice without that acceptance. The buyer can then trace repayment and settlement against the same marker.

This is a product hypothesis, not evidence of buyer demand. Signing adds work and exposes transaction information; a pilot must test whether reduced supplier payment pressure justifies that burden. The signature does not prove delivery, establish the signer's corporate authority, or itself guarantee enforceable legal assignment. Buyer onboarding, authority checks, payment directions and collections still need an off-chain agreement. No customer has validated these incentives in the discovery log below.

**Proposed pricing.** Charge one origination fee on the funded advance plus an agreed share of gross financing income. Collection is junior to the lender claim and capped by repayment remaining after that claim. The supplier bears the fee through reduced residual proceeds. The proposed invoice tier, day count and prices below are synthetic test inputs. There is no customer quote or geographic market-rate assumption.

## One replayed advance

All amounts are raw units of the test token. In the full-repayment fixture, face is 1,000,000 and principal is 800,000. Post-draw utilization is 8,000 basis points, yielding an annual rate of 800 basis points. The fixture bills one started day, so gross financing income is floor(800,000 × 800 ÷ 3,650,000) = 175. The protocol’s portion is floor(175 × 20%) = 35. Origination is 8,000. The lender earns 140. The recourse holdback of 80,000 leaves **720,000 usable units at funding**. Full repayment yields 800,140 to lender cash, 8,035 to the protocol and 271,825 to the supplier. In default, protocol revenue is zero. The [replay harness](off-chain/src/core-replay.ts) computes the quote and checks confirmed outputs against [independent expected amounts](off-chain/src/cases.ts).

Revenue of 8,035 is before underwriting, onboarding, collection, funding, reserve capital, chain fees and conversion costs. Their values and the pilot default rate are unverified. In this fixture, operating cost and any protocol-borne credit loss must total less than 8,035 per completed advance for a positive contribution. The protocol reserve needs an actual contributor. The prototype accepts voluntary contributions and does not assume a replenishment rate.

Recompute the example with `node scripts/business-economics.mjs`. The input is the observed [private Yaci full-repayment row](evidence/business-replay.json), including its funding and close IDs and expected and actual payouts. Pass a replay JSONL path containing a full row with `terms` to recompute from another run with the same fixture terms. The public [Preprod manifest](evidence/preprod/receipts.jsonl) independently records the same full-repayment payout amounts; its recovered full row omits `terms`, so the economics command uses the complete private replay fixture by default.

The model assumes one fully repaid invoice, 1,000,000 units of lendable cash before funding, a separately prefunded 20,000-unit reserve, an 80% advance, an 8% annual rate on a 365-day basis, one billed day, a 10% recourse holdback, a 1% origination fee on principal, and a 20% protocol share of gross interest. It floors advance, gross interest and fees, rounds recourse up to a whole unit, and assumes no credit loss in this specific scenario. Costs and demand remain unmeasured. The 8,035-unit result is gross protocol revenue in valueless TEST_USD and is the maximum combined cost and loss at break-even.

## Reverse-auction roadmap

The submitted business example uses the pool’s utilization-based rate and its observed replay payouts. A reverse auction has been designed and prototyped on `stretch/reverse-auction`. Its proposed benefit is a potentially lower financing charge when funded lenders compete. The auction sits outside the submitted core and contributes no revenue or savings to the example above.

A deployed auction needs to read the authenticated live pool datum as a reference input to compute the reserve rate on-chain, require funded lender commitments, and complete single- and multi-bidder replays on Cardano Preprod. Those replays would show the pool-rate fallback and any realized rate improvement under the fixture terms.

## Pilot and discovery

An AP lead would identify a stable reference on a redacted payable and identify the person authorized to sign. A supplier would compare usable cash, collection terms and conversion costs with their current offer. A factor would review the buyer, recourse and collection route and provide a written indicative quote. Compare approval-to-usable-cash time, all-in cost and failed payments against that existing route. Obtain consent before handling private records.

| Date | Role | Evidence supplied | Observation |
| --- | --- | --- | --- |

No customer conversations have been supplied. The log is empty.
