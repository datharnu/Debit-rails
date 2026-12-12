# InvoiceFlow

InvoiceFlow lets an approved buyer sign a payable and a supplier draw working capital against it. Lenders provide one test currency to the buyer’s pool. The supplier receives the advance less a disclosed recourse holdback. At settlement, anyone can check where the money went. The customer hypothesis is a distributor, its repeat suppliers and a financing partner. Proposed revenue is an origination fee plus a share of financing income. [Business example](BUSINESS.md)

**Built by Emmanuel Olagbemisoye, solo builder**, for Build DeFi on Cardano. InvoiceFlow is an unaudited testnet prototype. All amounts below are raw units of a valueless test currency, TEST_USD.

## What the replay demonstrates

A supplier holds an approved invoice for 1,000,000 units. The pool advances 800,000 and holds 80,000 of that advance as supplier recourse. The supplier can spend 720,000 immediately. On full repayment the lender earns 140, and the protocol receives 8,000 in origination fees plus 35 as its share of financing income. These are synthetic terms. The proposed first customers are a Lagos distributor, its repeat suppliers and a financing partner. Customer interviews, underwriting costs and willingness to pay remain open questions. [Business case and discovery log](BUSINESS.md)

| Private Yaci scenario | Lenders | Buyer repaid | Lender credit at close | Supplier at close | Protocol fee | Reserve left |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 2 | 1,000,000 | 800,140 | 271,825 | 8,035 | 20,000 |
| Partial | 2 | 715,000 | 800,140 | 0 | 0 | 14,860 |
| Default | 2 | 0 | 100,000 | 0 | 0 | 0 |
| Single lender | 1 | 1,000,000 | 800,140 | 271,825 | 8,035 | 20,000 |

In the partial case the supplier’s 80,000 holdback and 5,140 of reserve cover the lender’s shortfall. In default, exhausting both yields 100,000 for lenders against the 800,140 claim. Each row compares independently specified expected payouts with values read back from the closing transaction. The verifier also follows the accepted invoice into funding and the closed pool into lender redemption. [Fixtures](off-chain/src/cases.ts) · [Receipt verifier](off-chain/src/receipt.ts) · [Transaction history](JUDGES.md)

## Public Cardano Preprod transactions

Setup transactions from the first deployment attempt were located independently through Demeter and Koios. These transactions establish setup progress. Settlement requires a separate confirmed close for each scenario.

The full-repayment scenario reached a confirmed close. The public funding and close datums show a lender cash increase of 800,140, supplier payout of 271,825, protocol fee of 8,035, and reserve remaining of 20,000 TEST_USD. The replay stopped before lender redemption and did not produce a complete scenario manifest.

| Scenario | Acceptance | Funding | Repayment | Settlement |
| --- | --- | --- | --- | --- |
| Full repayment | [accept-full](https://preprod.cardanoscan.io/transaction/7b3ed22b47120a28eaa92eb26a424acc10493bf1e48ba22a64a68f970858f7ce) | [fund-full](https://preprod.cardanoscan.io/transaction/70096787f0c2cc0526d7ca8012e154d6d2bfcf8ffaefe83bef91a43dbfecc253) | [pay-full](https://preprod.cardanoscan.io/transaction/f68e528084ee3f39023e89fc6836ad662a51af2cd8dc101649a2e7295b80be21) | [close-full](https://preprod.cardanoscan.io/transaction/51850d03128ba062037df8536939e2aa010a0732d8e78f6d690edca655ec262e) |

| Full-repayment deployment | Script address | Policy ID |
| --- | --- | --- |
| Credit pool | `addr_test1wz54xqkzcjdeugw6c6gtg80rr0jjm7lwhjs9kuj0l7q629gps5fu5` | `a95302c2c49b9e21dac690b41de31be52dfbeebca05b724fff81a515` |

The following setup transactions came from an earlier Preprod attempt and were independently located through Demeter and Koios.

| Setup action | Preprod explorer |
| --- | --- |
| Register arbiter and prepare seeds | [`94545042689925c89e81816ecfb115aced361361fae06127e60223c836751ff4`](https://preprod.cardanoscan.io/transaction/94545042689925c89e81816ecfb115aced361361fae06127e60223c836751ff4) |
| Mint TEST_USD | [`1f88202abd445c09834e93c4ac92de384fe083d23a7da5ebc44fcea4a03c268b`](https://preprod.cardanoscan.io/transaction/1f88202abd445c09834e93c4ac92de384fe083d23a7da5ebc44fcea4a03c268b) |
| Distribute fixture balances | [`e20ac1017890135c5c67abbb4dc796cbf2e1c23a31992af4b35c888a5ed95b80`](https://preprod.cardanoscan.io/transaction/e20ac1017890135c5c67abbb4dc796cbf2e1c23a31992af4b35c888a5ed95b80) |
| Launch invoice-book Settings | [`829c4d3c1ef453b5cf0e078bf796af2b9181fa6c653af4410e7452ca5796bb64`](https://preprod.cardanoscan.io/transaction/829c4d3c1ef453b5cf0e078bf796af2b9181fa6c653af4410e7452ca5796bb64) |
| Initialize invoice registry | [`c8f826af8b8bc512224345745b1540ce96df990f54a020b3f96432d9dd5dda69`](https://preprod.cardanoscan.io/transaction/c8f826af8b8bc512224345745b1540ce96df990f54a020b3f96432d9dd5dda69) |

For provider setup, copy [.env.example](.env.example) to `.env.local` and follow the [Preprod configuration](PREPROD_STATUS.md). Run `just preprod-check` before connecting a test wallet.

## Run

Install Node 22, Aiken v1.1.24, just and Yaci DevKit 0.12.0. The aggregate check builds the validators and SDK, then starts a local ledger and exercises the actual transactions.

```sh
just verify
```

Run `just frontend` for the wallet interface. Configure the test-only provider and public deployment using [.env.example](.env.example). The buyer accepts invoice terms and repays. The supplier confirms the quoted advance and recourse holdback. Lenders deposit funds and redeem pool shares once the active invoice settles. [Demo script](DEMO.md)

## How the money moves

```mermaid
flowchart LR
  B[Buyer signature] --> I[Accepted invoice NFT]
  L[Lender deposits] --> P[Buyer pool]
  S[Delayed Settings] --> P
  I --> D[Atomic draw]
  P --> D
  D --> A[Supplier cash advance]
  D --> E[Recourse in escrow]
  R[Buyer payment] --> E
  E --> W[Settlement]
  V[Prefunded reserve] --> W
  W --> P
  W --> F[Protocol fee]
  W --> U[Supplier residual]
```

Cardano lets the draw spend the unique accepted invoice and authenticated pool output in one transaction. Settlement records lender cash and the remaining reserve in the pool datum. Distinct inline payout tags identify cash paid to the supplier and fee recipient. The marker prevents repeated funding of the same canonical payable **inside this registry on Cardano**. Assignments elsewhere and delivery of goods require off-chain checks. [Protocol](spec/invoiceflow.md) · [Security tests](SECURITY.md)

The first commit is the unmodified cardano-init scaffold. ContractsLibrary supplies Settings, delayed proposal and apply, credential authorization and stake-script registration. MeshJS builds transactions. Yaci runs the integration ledger. Demeter is the configured Preprod provider. [Code and licenses](PROVENANCE.md) · [Tool friction](FRICTION.md) · [Judging criteria](RUBRIC_MAP.md)

The [CI workflow](.github/workflows/check.yml) runs the strict gate and bundles the browser app on pushes and pull requests. The completed local run is recorded in [JUDGES.md](JUDGES.md).


## Contract and wallet behavior

| Stage | What the contracts enforce | What the participant sees |
| --- | --- | --- |
| Register a payable | The buyer signs the terms. The registry checks the buyer-scoped payable digest, records it permanently and mints one marker NFT. Each registry holds up to 64 digests. | The buyer submits terms. A supplier can look up the marker and see whether the invoice is accepted or funded. |
| Price and fund | The invoice and pool scripts check each other in the same transaction. The pool checks buyer identity, exposure cap, available cash and supplier consent. The rate follows post-draw utilization. The advance and fees round down, the recourse holdback and started financing days round up. | The supplier reviews the quote and signs the draw. The wallet receives the advance less recourse. |
| Provide liquidity | A buyer pool tracks up to 32 lender positions in one unspent transaction output (UTxO). One loan can be active at a time. Lenders can deposit or redeem shares when the pool has no outstanding loan. | The lender can inspect the pool, deposit and redeem. A competing spend requires a fresh transaction against the current pool output. |
| Repay and settle | Repayments accumulate in escrow. Full payment permits immediate close. A short payment can close after maturity. Cash covers lenders first, then protocol fees, then the supplier. Losses use supplier recourse, then the prefunded reserve, then lender capital. | The waterfall explainer shows who receives money and who bears a loss. Lender proceeds remain in the pool until redemption. |
| Administer | ContractsLibrary Settings authenticates configuration and delays the application of proposed changes. Credential authorization controls admin and arbiter actions. The registered stake script authorizes a freeze through a zero withdrawal. | A freeze stops new deposits and draws. Repayment, settlement and eligible withdrawals can continue. |

Each pool enforces its own exposure cap. Independent pool deployments can fund the same buyer. The protocol depends on external checks for invoice authenticity, legal assignment and collections. [Protocol specification](spec/invoiceflow.md) · [Operational limits](LIMITS.md)

## Security and verification

Payout tags bind payments to a pool, invoice and role. Validators check the expected token balance, minimum ADA preservation, finite draw intervals and exact continuation datums. Negative tests cover unauthorized funding, duplicate markers, altered terms, repeated payouts, stale pool references and position limits. Three property tests exercise value conservation, payment order and nonnegative payouts. [Attack-to-test table](SECURITY.md) · [Threat model](THREAT_MODEL.md)

Run `cd on-chain && aiken check -D --max-success 500` to repeat the randomized checks with warnings treated as errors. The strict devnet run and browser build are configured on push and pull requests. [Workflow](.github/workflows/check.yml) · [Recorded CI run](https://github.com/datharnu/Debit-rails/actions/runs/48942001906)

## Roadmap

Public verification of all four credit scenarios gates the reverse auction and its single- and multi-bidder replays. A dispute window and adjudication follow. Tranches and a yield view are design proposals. [Scope and limits](LIMITS.md)

## Hosted judge frontend

The hosted build provides an extension-free demo, network status and a published Preprod settlement verifier. [Host configuration and browser test](HOSTING.md)

The full submission gate is `just done-check`. It requires four published Preprod receipts, including redemption, along with the strict local checks. [Acceptance commands](JUDGES.md)
