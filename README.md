# InvoiceFlow

Suppliers can wait for an approved invoice to be paid while still needing cash to fulfill the next order. InvoiceFlow lets a buyer sign the payable, a supplier draw working capital from a buyer-specific lender pool, and everyone verify the repayment and loss allocation.

**[Try InvoiceFlow on Preprod](https://invoice-flow-odunayo.vercel.app/)** · [Network and policy status](https://invoice-flow-odunayo.vercel.app/status)

**Verify:** [Recompute the published settlement in your browser](https://invoice-flow-odunayo.vercel.app/verify-receipts), or run `just verify-receipts evidence/preprod/receipts.jsonl`. For the complete local and public verification gate, run `just done-check`; prerequisites and executable checks are in [JUDGES.md](JUDGES.md).

**Measured result: 4 of 4 Preprod scenarios have published settlement and first-lender redemption receipts**, with expected and actual payouts matching. [Receipt manifest](evidence/preprod/receipts.jsonl)

Built by **Emmanuel Olagbemisoye, solo builder**, for Build DeFi on Cardano. This is an **unaudited testnet prototype**. All monetary examples use raw units of valueless TEST_USD. The customer beachhead and pricing are hypotheses, explained in [BUSINESS.md](BUSINESS.md).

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

All four scenarios completed on **Cardano Preprod (network magic 1)**. The receipt verifier checks the acceptance-to-funding input, buyer payments, exact settlement balances and the first lender redemption from chain data. [Four verified receipts](evidence/preprod/receipts.jsonl)

| Preprod scenario | Acceptance | Funding | Repayment | Settlement | First lender redemption |
| --- | --- | --- | --- | --- | --- |
| Full repayment | [Accept](https://preprod.cexplorer.io/tx/7b3ed22b47120a28eaa92eb26a424acc10493bf1e48ba22a64a68f970858f7ce) | [Fund](https://preprod.cexplorer.io/tx/70096787f0c2cc0526d7ca8012e154d6d2bfcf8ffaefe83bef91a43dbfecc253) | [Repay](https://preprod.cexplorer.io/tx/f68e528084ee3f39023e89fc6836ad662a51af2cd8dc101649a2e7295b80be21) | [Settle](https://preprod.cexplorer.io/tx/51850d03128ba062037df8536939e2aa010a0732d8e78f6d690edca655ec262e) | [Redeem](https://preprod.cexplorer.io/tx/5167732e66f166b29f9963554ff7190a17875f5e8f963986b10ff96be7a1576f) |
| Partial repayment | [Accept](https://preprod.cexplorer.io/tx/c010de2c165598b2e82c857316b9c7b76a978303fc53500ffc44242b49286d60) | [Fund](https://preprod.cexplorer.io/tx/2d6a8fdadac5d66017b0523fc7e3cf0f5328cd05fcf1d07249736211af007098) | [Repay](https://preprod.cexplorer.io/tx/1a1a780d8cf1c73572489571e9b4583acc7adb4318ca621cb615c3984ce0755e) | [Settle](https://preprod.cexplorer.io/tx/01e650e4ef73c76c9e5f0e36a7c3486fd74a949543f95e3795bbc7097159a6e4) | [Redeem](https://preprod.cexplorer.io/tx/7c42e566a00c808579ece404c36431a2de6c9c7ce48d8484250988c417fd98fa) |
| Buyer default | [Accept](https://preprod.cexplorer.io/tx/966494a77d60691996337e8f896d1182b54af583ee76d06e7b6f41eab61cb6c5) | [Fund](https://preprod.cexplorer.io/tx/dda4ec62c8091e5cfc423a087c64bb9c2d9eca3f00ba5e38472e9d0cc3923130) | No payment | [Settle](https://preprod.cexplorer.io/tx/3a674eddd807b10de0ae551c53cb5440800df8e97c3c9a37f5a541aedc6e88f4) | [Redeem](https://preprod.cexplorer.io/tx/9d17ec8ad8c452d943fd42cd72e553302c359df317231fb8e336dba9155e9be9) |
| Single lender | [Accept](https://preprod.cexplorer.io/tx/c7cd3022ccb3a58bc5a4bc4ed2d74822b491aa30803b38d1ac1137f8a76bc5fe) | [Fund](https://preprod.cexplorer.io/tx/e88ef9187811f7cd2b44fe559d02c38c3891bdeb7a47b4739c29169a0878e21e) | [Repay](https://preprod.cexplorer.io/tx/6d61411ca6c98320dd0925b9fb0438b1bc6b612fba31ad83238da75302b89258) | [Settle](https://preprod.cexplorer.io/tx/0c34e9ea8ee0495daabc8ac33113759879d62cea1337e6972f1400e9ecb8c049) | [Redeem](https://preprod.cexplorer.io/tx/052461250532392c9aa780d41ca80408c7a4ed8a8d77a5ac6c85efda4ae403af) |

| Preprod script | Address | Policy ID |
| --- | --- | --- |
| Invoice registry | `addr_test1wzkpstu7x6q05u6z8apjwnfwdv9k8qk5ur49xu6h4ufnnrqjrzydu` | `ac182f9e3680fa73423f43274d2e6b0b6382d4e0ea537357af13398c` |
| Full repayment pool | `addr_test1wz54xqkzcjdeugw6c6gtg80rr0jjm7lwhjs9kuj0l7q629gps5fu5` | `a95302c2c49b9e21dac690b41de31be52dfbeebca05b724fff81a515` |
| Partial repayment pool | `addr_test1wzwx2jx2a4a4umkn4mxptlf9yf4ee8wwdevn0cwzhhg6taq5nyda9` | `9c6548caed7b5e6ed3aecc15fd25226b9c9dce6e5937e1c2bdd1a5f4` |
| Buyer default pool | `addr_test1wrtpsgdk3kz3g4p2p377jm23979njs833gh0548jk95p5zsy73nrf` | `d61821b68d8514542a0c7de96d512f8b3940f18a2efa54f2b1681a0a` |
| Single lender pool | `addr_test1wrg25s25kf3pnlxrhj00vpf8ha3q5sj0pyxg9zer6suhaqg3fp69c` | `d0aa4154b26219fcc3bc9ef60527bf620a424f090c828b23d4397e81` |

| Preprod scenario | Lender credit | Supplier payout | Protocol fee | Reserve left |
| --- | ---: | ---: | ---: | ---: |
| Full repayment | 800140 | 271825 | 8035 | 20000 |
| Partial repayment | 800140 | 0 | 0 | 14860 |
| Buyer default | 100000 | 0 | 0 | 0 |
| Single lender | 800140 | 271825 | 8035 | 20000 |

The following setup transactions came from an earlier Preprod attempt and were independently located through Demeter and Koios.

| Setup action | Preprod explorer |
| --- | --- |
| Register arbiter and prepare seeds | [`94545042689925c89e81816ecfb115aced361361fae06127e60223c836751ff4`](https://preprod.cexplorer.io/tx/94545042689925c89e81816ecfb115aced361361fae06127e60223c836751ff4) |
| Mint TEST_USD | [`1f88202abd445c09834e93c4ac92de384fe083d23a7da5ebc44fcea4a03c268b`](https://preprod.cexplorer.io/tx/1f88202abd445c09834e93c4ac92de384fe083d23a7da5ebc44fcea4a03c268b) |
| Distribute fixture balances | [`e20ac1017890135c5c67abbb4dc796cbf2e1c23a31992af4b35c888a5ed95b80`](https://preprod.cexplorer.io/tx/e20ac1017890135c5c67abbb4dc796cbf2e1c23a31992af4b35c888a5ed95b80) |
| Launch invoice-book Settings | [`829c4d3c1ef453b5cf0e078bf796af2b9181fa6c653af4410e7452ca5796bb64`](https://preprod.cexplorer.io/tx/829c4d3c1ef453b5cf0e078bf796af2b9181fa6c653af4410e7452ca5796bb64) |
| Initialize invoice registry | [`c8f826af8b8bc512224345745b1540ce96df990f54a020b3f96432d9dd5dda69`](https://preprod.cexplorer.io/tx/c8f826af8b8bc512224345745b1540ce96df990f54a020b3f96432d9dd5dda69) |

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

The [CI workflow](.github/workflows/check.yml) runs `just verify` and builds the browser app on pushes and pull requests. The broader `just done-check` also scans secrets, verifies public receipts and checks submission docs. Recorded local results are in [JUDGES.md](JUDGES.md).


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

Run `cd on-chain && aiken check -D --max-success 500` to repeat the randomized checks with warnings treated as errors. The strict devnet run and browser build are configured on push and pull requests. [Workflow](.github/workflows/check.yml) · [Recorded CI run](https://github.com/datharnu/Debit-rails/actions/runs/49034322889)

## Roadmap

The submitted core uses the pool’s utilization-based rate. The reverse auction is designed and prototyped on the separate `stretch/reverse-auction` branch. It remains roadmap for the submitted core.

To integrate the auction, the draw must read the authenticated live pool datum as a reference input and compute the reserve rate on-chain. Lenders must commit actual funds with their bids. A Cardano Preprod replay must verify the pool-rate fallback with one bidder and the winning discount with multiple bidders.

A dispute window, adjudication, tranches, and a yield view are also roadmap. [Scope and limits](LIMITS.md)

## Hosted judge frontend

[Open InvoiceFlow](https://invoice-flow-odunayo.vercel.app/) · [Network and policy status](https://invoice-flow-odunayo.vercel.app/status) · [Verify the published settlement](https://invoice-flow-odunayo.vercel.app/verify-receipts)

### Try it in 3 minutes

1. Open **Network and policy status** and confirm **Cardano Preprod, network magic 1**.
2. Select **Create test wallet** to generate a browser session wallet. This takes no browser extension.
3. Open **Verify the published settlement** and select **Verify published scenario**. Compare the four values to the full-repayment row above.

For a live wallet run, select **Try the live demo** and follow the next action in the progress panel. The demo creates a wallet, requests test ADA, prepares the three roles, and guides you through lender redemption. Multiple Preprod confirmations make this flow longer than the three-minute walkthrough. [Faucet configuration and browser test](HOSTING.md)

The full submission gate is `just done-check`. It requires four published Preprod receipts, including redemption, along with the strict local checks. [Acceptance commands](JUDGES.md)

## Shared receivable financing, v2

The experimental v2 SDK and replay finance one payable from two direct lenders
under one capacity limit. Preprod receipts demonstrate full, partial and default
settlement with per-lender payouts. `just v2-verify-receipts` recomputes the three
waterfalls from confirmed outputs. [Judge evidence](JUDGES.md#phase-1-shared-receivable-financing) ·
[Protocol and deployment limits](spec/receivable-v2.md)

The milestone 2 market-pool SDK adds two authenticated pools funding the same
invoice, on-chain utilization quotes, tagged settlement collection and LP
redemption. The original deployed pools retain their own validators. Run
`just pool-verify-receipts` to inspect the new public proof.
[Pool architecture and limits](spec/receivable-v2.md#milestone-two-pool-integration) ·
[Milestone 2 evidence](evidence/milestone-2/)

## Judge walkthrough and recovery

Open `/shared-financing` in the local frontend for the recorded two-pool lifecycle, all three repayment outcomes, current-state lookup, and independent Preprod verification. Connected-wallet controls use public deployment configuration and keep pending transaction hashes across reloads. The recorded deployment is empty; it supplies evidence, not wallets to spend from. [Three-minute judge guide](JUDGE_WALKTHROUGH.md)

A separately versioned recovery validator has confirmed expiry of an unfunded invoice with an exact 40,000-unit buyer reserve refund. Run `just verify-expiry` to read and verify it. Existing immutable deployments keep their original expiry limitation. Minimum ADA and the identity marker remain locked.

CI runs on-chain expiry refusal tests, 500-sample properties, domain/parity tests, Yaci integrations, web typechecking and the production build. Public Preprod replays/verifiers and interactive browser checks run outside CI. The new view and controls have local build and browser validation; repository changes do not automatically publish the hosted website.
