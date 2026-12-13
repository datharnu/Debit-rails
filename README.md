<div align="center">

# InvoiceFlow

**Two pools. One invoice limit.**

Working capital against buyer-approved invoices, enforced on Cardano.

[Open the v2 walkthrough](https://invoice-flow-odunayo.vercel.app/shared-financing) ·
[Judge guide](JUDGE_WALKTHROUGH.md) ·
[Verified results](evidence/milestone-2/preprod-verification.json)

<a href="https://github.com/datharnu/Debit-rails/actions/workflows/check.yml"><img src="https://github.com/datharnu/Debit-rails/actions/workflows/check.yml/badge.svg" alt="InvoiceFlow verification CI status" /></a>
<a href="JUDGES.md"><img src="https://img.shields.io/badge/network-Cardano_Preprod-0033AD" alt="Network: Cardano Preprod" /></a>
<a href="RUBRIC_MAP.md"><img src="https://img.shields.io/badge/built_with-cardano--init-285C4D" alt="Built with cardano-init" /></a>
<a href="PROVENANCE.md"><img src="https://img.shields.io/badge/ContractsLibrary-v0.2.0-285C4D" alt="ContractsLibrary v0.2.0" /></a>
<a href="SECURITY.md"><img src="https://img.shields.io/badge/status-unaudited_testnet-orange" alt="Status: unaudited testnet prototype" /></a>

> **Not built / not claimed**
> The extension-free guided demo is **v1**. The primary **v2 market-pool walkthrough** presents recorded Preprod evidence; the separate **Settings snapshot proof is SDK/CLI evidence and is not part of that walkthrough**. DAO disputes and the funded auction are **not built** in this submission. Vesting is skipped. This is an unaudited testnet prototype.

<a href="https://invoice-flow-odunayo.vercel.app/shared-financing">
  <img src="evidence/shared-financing-desktop.png" width="1200" alt="InvoiceFlow desktop homepage showing invoice financing and the recorded two-pool settlement" />
</a>

</div>

**v2 market pools are the submission; everything else is supporting evidence.** Start with the [two-pool walkthrough](https://invoice-flow-odunayo.vercel.app/shared-financing): choose Full, Partial or Default, then follow the invoice from buyer approval through lender redemption. No wallet is needed to inspect the recorded evidence.

A supplier draws working capital against a buyer-approved invoice. Two independent liquidity pools can finance that invoice while Cardano enforces one shared lifetime principal limit. Repayment follows a deterministic holdback, reserve and lender-loss waterfall.

The primary v2 Preprod proof covers full, partial and default repayment, a same-invoice capacity race, independent invoice concurrency, pool collection and **15 distinct LP redemptions**. Live browser verification recomputes **six market-pool settlements**: the three repayment scenarios below, one capacity-race invoice and two independent invoices. These all belong to the market-pool replay; direct-lender runs are separate supporting evidence. It also checks for open loans. The recorded pools are empty; the walkthrough supplies evidence, not spending keys.

Built by **Emmanuel Olagbemisoye, solo builder**, for Build DeFi on Cardano. This is an **unaudited testnet prototype**, using synthetic invoices, controlled test wallets and valueless TEST_USD. Customer demand, legal assignment and collections require external validation. [Business hypothesis log](BUSINESS.md)

## Submission scope and version map

<details>
<summary>Version details: primary v2 deployment and supporting evidence</summary>

| Version and submission role | Contract path | Deployment and interface | Receipts and verifier |
| --- | --- | --- | --- |
| **v2 market pools — primary submission protocol** | `receivable_market` + `receivable_pool`; two pools share invoice capacity | Cardano Preprod; [hosted walkthrough and operator controls](https://invoice-flow-odunayo.vercel.app/shared-financing) | [Public journal](evidence/milestone-2/preprod.jsonl), [verified results](evidence/milestone-2/preprod-verification.json); `just pool-verify-receipts` |
| v1 — original guided demo and compatibility path | `invoice_book` + `liquidity`; one active loan per pool | Cardano Preprod; [extension-free guided demo](https://invoice-flow-odunayo.vercel.app/#demo). `/status` and `/verify-receipts` report this original deployment | [Four lifecycle receipts](evidence/preprod/receipts.jsonl); `just verify-receipts evidence/preprod/receipts.jsonl` |
| v2 direct lenders — milestone-one accounting/validator baseline | `receivable`; lender wallets fund directly | Cardano Preprod; SDK/CLI evidence, not the guided homepage demo | [Three outcomes and concurrency journal](evidence/v2/preprod.jsonl); `just v2-verify-receipts` |
| Recovery version — separate tested extension | `receivable_recovery`; unfunded-expiry reserve refund | Separate Preprod deployment; [40,000-unit refund](https://preprod.cardanoscan.io/transaction/336c42135203674e62402b2462680f587b786946a285a2be75c26d91ec34f6fd) | [Recovery journal](evidence/judge-ready/expiry-preprod.jsonl), [verification](evidence/judge-ready/expiry-verification.json); `just verify-expiry` |
| Settings snapshot — separate extension | `receivable_market` + `receivable_snapshot_pool`; full applied credit record in each loan | Fresh Preprod deployment; SDK/CLI lifecycle. The primary walkthrough and operator controls retain the original pool ABI | [Completed journal](evidence/library-extension/settings-preprod.jsonl); `just verify-settings-snapshot`, `just settings-snapshot-costs` |

All paths are testnet-only. Existing deployments keep their immutable validators. An [isolated rebuild comparison](evidence/library-extension/validator-compatibility.json) found all 27 existing compiled entries unchanged. Old invoices cannot gain the recovery action. Capital moves from an idle v1 pool only through lender-authorized redemption and a new deposit; no automatic migration is claimed. [Policies and addresses](JUDGES.md) · [Versioned protocol specification](spec/receivable-v2.md)

</details>

## Primary v2 result

One invoice has face 1,000,000 and principal limit 800,000. Pool A advances 500,000 and pool B advances 300,000. The supplier receives 720,000 at draw; 80,000 remains as recourse holdback and 40,000 is dedicated reserve. Each pool independently derives its utilization-based quote on-chain.

| Preprod scenario | Pool A claim paid | Pool B claim paid | Protocol fee | Supplier at close | Reserve returned to buyer | Contracted claim loss |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Full repayment](https://preprod.cardanoscan.io/transaction/09b079d7e888b9f102a8d0fa696b5ace0fefc05f1d729bbd1038ce1c0a3e649a) | 500,063 | 300,028 | 8,021 | 271,888 | 40,000 | 0 |
| [Partial: buyer pays 600,000](https://preprod.cardanoscan.io/transaction/5fc46cfa3130f3c96137d2df03b817c648a9a3475045e352616cbf2a4215bae6) | 450,005 | 269,995 | 0 | 0 | 0 | 80,091 |
| [Default: buyer pays 0](https://preprod.cardanoscan.io/transaction/8205e73a6599343eb432e6a44328a75fef22c0cd5b153e7d7cc9283e252353d0) | 75,000 | 45,000 | 0 | 0 | 0 | 680,091 |

Amounts are raw TEST_USD units. Claim loss includes unpaid financing income. These v2 quotes differ from the original v1 fixture's 800,140 aggregate lender claim; they are separate deployments and fixtures. The v2 aggregate claim is 800,091. [v1 evidence and exact figures](JUDGES.md) · [v2 ledger verifier](off-chain/src/pool-receipt.ts)

Settlement sends each pool a uniquely tagged receipt. Collection consumes that receipt and references the authentic terminal invoice before crediting pool cash and clearing its loan. LP shares redeem only when that pool is idle.

## Shared-capacity race: one winner

Two fresh signed draws from different pools were submitted concurrently against the **same invoice output**, with only 300,000 principal capacity. Each attempted to draw the full 300,000. The [winning draw](https://preprod.cardanoscan.io/transaction/60f59e05aa1349b51fc7f872f3b9bbb55b660ef549bdca49a76b8bb0e32b521c) confirmed as that output's successor. The competing transaction has no confirmed successor; rebuilding its draw from the winning state failed the shared-capacity check **before resubmission**.

The journal records both submissions and the rebuild assertion. This is not a claim that an over-capacity rebuilt transaction was submitted to and rejected by a node. Validator rejection tests and mutation checks separately exercise the capacity guard. Two independent invoice/pool draws both confirmed: [A](https://preprod.cardanoscan.io/transaction/108e403106d05c5390682e3d4e34d637504e3b0b91164ce660ca8b4fe864f811), [B](https://preprod.cardanoscan.io/transaction/a0fc5a3f23e1e36b0aa944e95790826f67b53f06def233f52d8801a12913d485).

Draws serialize per invoice and per pool, not through a global invoice lock. These two-pool observations do not establish production throughput. [Race implementation](off-chain/src/pool-replay.ts) · [Public journal](evidence/milestone-2/preprod.jsonl) · [Independent verification](evidence/milestone-2/preprod-verification.json)

## Measured tests and model coverage

Current Aiken groups below are **disjoint**, not cumulative milestone totals. Every property runs with `--max-success 500` in the current Justfile and CI.

| Current test scope | Unit tests | Properties | Total tests | Property samples |
| --- | ---: | ---: | ---: | ---: |
| v1 compatibility modules, including scaffold/test asset | 48 | 3 | 51 | 1,500 |
| v2 accounting + direct-lender validator | 22 | 2 | 24 | 1,000 |
| v2 market + pool validators | 46 | 0 additional | 46 | Reuse the accounting properties |
| Separate recovery validator | 31 | 0 additional | 31 | — |
| Separate Settings-snapshot pool extension | 23 | 0 additional | 23 | — |
| **Current full suite** | **170** | **5** | **175** | **2,500** |

The historical cumulative checkpoints were 75 tests after direct financing, 121 after market pools and 152 after recovery. They must not be added together. These are test instances across versioned validators, not a count of unique invariants; recovery and snapshot versions include retained validator regressions. Earlier v1-only records retain their counts for those commits. [Current per-module measurement](evidence/library-extension/measured-tests.json) · [Historical checkpoints](JUDGES.md)

| Additional model/reference coverage | Measured cases |
| --- | ---: |
| TypeScript generated portfolios, 1–32 lenders, conservation and proportional rounding error below one raw unit | 3,200 |
| Every payment amount 0–1,000 for the fixed two-claim portfolio | 1,001 |
| Compiled Aiken versus TypeScript: allocation / append / settlement / CBOR / partial-price quotes | 160 / 32 / 3 / 2 / 32 = **229** |

The v1 properties check financial conservation, priority and nonnegative payouts. The two v2 properties check allocation conservation and proportional fairness. These generated cases and samples are not additional independent unit-test counts. They prove accounting rules, not maximum-size transaction budgets. [Reference tests](off-chain/src/receivable-v2.test.ts) · [Compiled parity](off-chain/src/receivable-v2-parity.test.ts) · [Aiken properties](on-chain/lib/receivable_v2.ak)

## Observed v2 costs on Preprod

| Action | Signed bytes | Fee (tADA) | Memory units | Step units |
| --- | ---: | ---: | ---: | ---: |
| [LP deposit (pool A)](https://preprod.cardanoscan.io/transaction/52e81c664b7bf27a385f124a25d21406dbe7374a98d13ee81c103764445e6f45) | 814 | 0.374536 | 583,366 | 201,522,072 |
| [Buyer acceptance](https://preprod.cardanoscan.io/transaction/23ff09bd66daf6156b6d3238e7add185034292f5eac601007968ae87678c6894) | 1,164 | 0.381713 | 731,195 | 249,817,745 |
| [Reserve contribution](https://preprod.cardanoscan.io/transaction/b9b21b6829608ec79d278032331b2ff65986aea522226e69cd57636a34753e19) | 831 | 0.337587 | 374,379 | 126,566,103 |
| [Pool A draw (500,000)](https://preprod.cardanoscan.io/transaction/31975b2bc94b0dddb193c475f808b02b4dbc90869281e848cbed1e79426624e6) | 1,873 | 0.657672 | 2,052,434 | 713,375,537 |
| [Pool B draw (300,000)](https://preprod.cardanoscan.io/transaction/a4c4ac56caf7939da0893613896d12228bcf8dfd265df1345c774df7f4353afe) | 1,920 | 0.662619 | 2,089,126 | 723,944,002 |
| [Buyer repayment](https://preprod.cardanoscan.io/transaction/e01adfb99715d9d1d0a4a767c332e04f8ad66e24ebceb90ab9aff608fc2eca58) | 1,011 | 0.352056 | 454,084 | 153,611,377 |
| [Invoice settlement](https://preprod.cardanoscan.io/transaction/09b079d7e888b9f102a8d0fa696b5ace0fefc05f1d729bbd1038ce1c0a3e649a) | 1,851 | 0.450255 | 1,160,811 | 435,572,893 |
| [Pool A collection](https://preprod.cardanoscan.io/transaction/75c62913bec17d7eaac91160beb050dcc6222848b42535f5145adbd1d7322ae9) | 804 | 0.411848 | 1,042,581 | 357,618,927 |
| [Pool B collection](https://preprod.cardanoscan.io/transaction/96ecf3ba8f3e4df083f81b958f7067026525e56a1e8253374237cded278e26ba) | 714 | 0.405989 | 1,017,475 | 351,369,153 |
| [LP redemption (pool A)](https://preprod.cardanoscan.io/transaction/7df52f6bf6ca8e2c33434f203cc8f6d482cc88b0899197d1947ad0f0d2c8db7d) | 921 | 0.374424 | 527,632 | 179,269,126 |
| [LP redemption (pool B)](https://preprod.cardanoscan.io/transaction/79e60b7d0504d9a7062f5c7cc09c0789e4ee4549cea3c7f5b0807ed33af0e2cc) | 827 | 0.367159 | 490,162 | 165,851,717 |

These are **confirmed signed transaction sizes**, charged ledger fees, and summed execution budgets recorded in redeemers. They are not unsigned builder sizes or a wall-clock CPU benchmark. The earlier [builder journal](evidence/milestone-2/costs.json) explicitly records unsigned sizes; [ledger read-back](evidence/milestone-2/ledger-costs.json) is the source for this table. These fixtures use reference scripts. Reference publication, minimum ADA and collateral are separate; no 32-claim maximum-size ledger proof is claimed.

Run `just pool-costs` to independently read and compare the recorded ledger values.

## Security evidence and limits

Markers authenticate invoice and pool states. Partner Draw redeemers, supplier consent, cash debits, holdback backing, exact continuations and invoice-bound payout tags are independently checked on-chain. The validators check invoice-bound receipts, matching collection and cleared loan state to guard against duplicate claim payment. Tests exercise these checks: [`receipt_requires_matching_pool_collection`](on-chain/validators/receivable_pool.ak#L692), [`reject_collection_without_terminal_invoice`](on-chain/validators/receivable_pool.ak#L710) and [`reject_collection_after_loan_cleared`](on-chain/validators/receivable_pool.ak#L779). This is tested behavior, not an audited guarantee. Six selected source mutations were tested in isolated copies, leaving deployable sources unchanged:

| Weakened rule | Test that caught it |
| --- | --- |
| Use face instead of approved principal limit | `receivable_market.reject_draw_over_shared_limit` |
| Remove supplier-signature requirement | `receivable_market.reject_unsigned_supplier` |
| Accept an inflated pool quote | `receivable_pool.reject_fabricated_quote` |
| Replace cumulative allocation with independent floors | `receivable_v2.allocation_conserves_cash` |
| Permit expiry before maturity | `receivable_recovery.reject_expiry_before_maturity` |
| Weaken exact snapshot continuation to cash equality | `receivable_snapshot_pool.reject_forged_parameter_snapshot` |

All six selected mutants were caught. This is a bounded mutation sample, not exhaustive mutation coverage or an audit. [Current mutation report](evidence/library-extension/security-mutations.json) · [Reproduction script](scripts/check-security-mutations.py)

[Four tampered pool receipt records](evidence/milestone-2/receipt-negative-checks.json) and [six direct-lender receipt tamper cases](evidence/v2/validation.json) were rejected by read-only verification. Validator attack tests, receipt tampering, transaction-building refusals and node-submitted rejections are distinct evidence categories. A complete public malicious-transaction replay campaign is not claimed. [Security controls](SECURITY.md) · [Threat model](THREAT_MODEL.md) · [Operational limits](LIMITS.md)

The recovery extension returns dedicated reserve to the buyer only after an unpaid, unfunded invoice expires. Its terminal marker and minimum ADA remain locked. Old deployments retain the unfunded-expiry limitation. External duplicate assignments, buyer fraud, collections and legal enforceability remain outside the contracts.

## Tools and reproducibility

| Library part / tool | How InvoiceFlow uses it | File |
| --- | --- | --- |
| ContractsLibrary Settings | Authenticate current credit parameters for pool deposits and draws, and protocol pause controls for invoices | [credit.ak](on-chain/lib/credit.ak), [protocol_settings.ak](on-chain/lib/protocol_settings.ak), [receivable_pool.ak](on-chain/validators/receivable_pool.ak) |
| ContractsLibrary delayed Settings proposal/apply | Propose cap and fee changes, activate them after the delay, and snapshot applied parameters in the separate pool extension | [credit-settings.ts](off-chain/src/credit-settings.ts), [receivable_snapshot_pool.ak](on-chain/validators/receivable_snapshot_pool.ak), [ledger composition test](off-chain/src/settings-snapshot.integration.test.ts) |
| ContractsLibrary authorization | Check authorized credentials through transaction signatures and withdrawals | [credit.ak](on-chain/lib/credit.ak), [freeze_authority.ak](on-chain/validators/freeze_authority.ak) |
| ContractsLibrary `withdraw_zero` | Accept freeze-authority credential registration; the authority validator separately requires an arbiter-authorized zero withdrawal | [freeze_authority.ak](on-chain/validators/freeze_authority.ak) |
| cardano-init | Generate the Aiken, MeshJS and Yaci component scaffold; retain the CIP-57 blueprint and environment configuration interfaces | [AGENTS.md](AGENTS.md), [Justfile](Justfile), [blueprint consumer](off-chain/src/receivable-pool.ts) |

ContractsLibrary is pinned to **v0.2.0**. [Exact module call sites, tests and receipts](RUBRIC_MAP.md) · [Reuse and licenses](PROVENANCE.md). DAO disputes remain **not built**; vesting is skipped because there is no agreed staged-release requirement.

### Confirmed Settings snapshot proof

The original market pools already read authenticated current credit Settings. The separate `receivable_snapshot_pool` additionally records the full applied parameter record in each loan. A real library proposal changes the per-pool principal cap from 800,000 to 300,000 and origination from 100 to 200 basis points. Before activation, pool A draws 500,000 under the old record. After the demo-scale 240,000 ms (four-minute) application delay (measured from the proposal validity upper bound; not a recommended production governance delay), a 500,000-unit new draw is refused by the builder and pool B draws 300,000 under the new record. Pool A retains its original terms through collection. Both pools redeem to zero cash/shares and no open loans.

[Propose](https://preprod.cardanoscan.io/transaction/aae7ea795ed4fd1cca7010a42ae9fcf139f045944701e664108da20386b7067b) · [Old draw](https://preprod.cardanoscan.io/transaction/8238d96942f5427d3b76e90d5aef22c24044fb4f10716a24e680adfda675e095) · [Apply](https://preprod.cardanoscan.io/transaction/c33358e0d26baa1ba594cd23be36ea5f0b537abde34341492534146d6fa361f9) · [New draw](https://preprod.cardanoscan.io/transaction/08815fd4e43397a945204634a79094e4047697656c2593962466cf4899f8d8a8) · [Independent verification](evidence/library-extension/settings-preprod-verification.json) · [Four read-only tamper rejections](evidence/library-extension/settings-receipt-negative-checks.json)

| Separate extension action | Signed bytes | Fee (tADA) | Memory | Steps |
| --- | ---: | ---: | ---: | ---: |
| Settings launch | 3,401 | 0.315385 | 122,737 | 44,845,068 |
| Settings propose | 3,538 | 0.322875 | 135,537 | 54,880,575 |
| Old-parameter draw | 1,897 | 0.654766 | 1,999,072 | 696,756,309 |
| Settings apply | 3,449 | 0.317800 | 122,500 | 49,246,204 |
| New-parameter draw | 1,982 | 0.673729 | 2,183,351 | 758,581,561 |

[All ten measured actions](evidence/library-extension/settings-ledger-costs.json) include settlement, collection and redemption. These are observed signed ledger costs, not maximum-size benchmarks. The fixture uses one controlled credential across roles and a separately minted test denomination. The corrected local early-apply test requires actual validator evaluation. The original Preprod early-apply attempt was a builder interval refusal, as recorded by the journal correction; its before/after activation proof uses confirmed Settings and draw lineage. The cap failure is a builder refusal. None is a submitted node rejection. DAO remains **not built**, and vesting is skipped. The [source audit](evidence/library-extension/source-audit.json) distinguishes availability from integration.

Use Node 22, Aiken 1.1.24, just and Yaci DevKit 0.12.0:

```sh
just verify
just mutation-check
cd off-chain
npm run typecheck:web
```

Public, read-only evidence checks, from the repository root:

```sh
just pool-verify-receipts
just verify-expiry
just v2-verify-receipts
just pool-costs
just verify-settings-snapshot
just settings-snapshot-costs
```

The [CI workflow](.github/workflows/check.yml) runs the strict Yaci gate, 500-sample properties, mutation checks, chain-proxy route checks, web typechecking and production build. Public Preprod replay/verification and interactive browser checks run outside CI. [CI for pushed commit `87b24bf` — in progress at the last check](https://github.com/datharnu/Debit-rails/actions/runs/49137694590). [Historical passing CI for `f1b9057`](https://github.com/datharnu/Debit-rails/actions/runs/49132315519) covers that commit only; these README edits are not yet committed, and their final submitted commit must pass its own CI · [Current local/public release checks](evidence/library-extension/validation.json) · [Judge evidence](JUDGES.md)

The hosted `/shared-financing` route is published and mobile-corrected. [Current hosted verification](evidence/library-extension/hosted-release.json). For local reproduction, run `just frontend` and open that route on loopback. Connected-wallet controls retain pending hashes across reloads, but real extension signing through that new panel has not been rehearsed. The fresh extension-free guided homepage flow remains v1. [Hosting](HOSTING.md) · [Judge guide](JUDGE_WALKTHROUGH.md)

## Business and next milestones

The proposed first users are a distributor, repeat suppliers and a financing partner. Customer interviews, underwriting costs and willingness to pay remain open questions. Test-wallet loops are mechanism evidence, not traction. [Business case](BUSINESS.md)

The next proposed protocol build is a **funded auction**: actual bid escrow, lowest rate first, a fixed tie-break, bounded fills and expiry refunds, followed by accounting tests and a confirmed replay. The separate `stretch/reverse-auction` prototype is not integrated into the submission core.

ContractsLibrary DAO disputes remain **not built** under the cut rule; [the bounded bond design](spec/contracts-library-extension.md) has no end-to-end court receipts. Vesting is skipped because this release has no agreed staged-release obligation. Further adversarial transaction campaigns, maximum-size measurements, buyer/portfolio exposure controls, invoice evidence and attestations, refinancing, ERP/accounting imports, collections, insurance, portfolio vaults, tranches and participations are **not built in this assignment**. [Scope and limits](LIMITS.md)
