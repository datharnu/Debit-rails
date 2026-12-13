# Tooling friction

| Step | Observed behavior | Resolution |
| --- | --- | --- |
| cardano-init v0.6.1 | Generated the Aiken/Mesh/Yaci starter in 0.11 s. Detected missing tools and Node 20.20.2. Initial scratch build took 71.92 s. | Used Node 22.23.4, Aiken v1.1.24, just 1.51.0 and native Yaci 0.12.0. The public initial scaffold commit remains separately identifiable. |
| Cold scratch devnet | Generated 150 s readiness deadline expired during binary downloads. A warm retry encountered a macOS Unix socket path length error. | Prefetched Yaci binaries and used a short runtime path. The entry gives the readiness check up to ten minutes on cold installs. |
| Generated Settings suite | Two 180 s proposal validity windows exceeded the 240 s outer budget used in the initial validation harness. | Extended the harness runtime. A fresh M1 clone subsequently passed all 11 live JS tests in 393.25 s including framework overhead. |
| Predicate dependency | The generator pinned Aiken predicates 0.1.0 alongside the Mesh 0.2.0 SDK. | Explicitly aligned Aiken and Mesh at 0.2.0 and exercised Settings on-chain. |
| Yaci faucet and decoded data | Concurrent suites hit HTTP 500. Mesh decoded constructor indices as bigint. | Serialized files and normalized constructor indices before comparison. |
| Credit Settings | A proposal with current and pending credit parameters needed 1,784,340 lovelace. The SDK default supplied 1,500,000. | Launch the credit Settings output with 4,000,000 test lovelace. The proposal keeps that coin at the authenticated output. |
| Preprod | Demeter configuration requires a provisioned Preprod port and runner-supplied key. | Vite proxies through the local server, checks the endpoint and keeps the Demeter key server-side. The replay checks network magic before signing. |

Sources include the [pinned generator](https://github.com/input-output-hk/cardano-init/tree/d2f47310b528a7e3818a5527cd1198009b8ad359/templates), the [SDK Settings builder](https://github.com/input-output-hk/contracts-library/blob/34747a100eb1be1c0477eec2ff09c2e76b9c614e/offchain/meshjs/lib/src/settings/settings.ts), and the [strict reproducible checks](JUDGES.md).

The production browser bundle initially failed on the Mesh import of Node’s pbkdf2Sync. The Vite integration now supplies browser polyfills. A large SDK bundle remains a first-load cost.

An authenticated request on the Preprod hostname returned Preview genesis (magic 2). The port key determines the serving network. Before signing, both the browser and replay CLI require Preprod magic 1. [Demeter port routing](https://demeter.run/docs/blockfrost)

A later authenticated genesis check returned Preprod magic 1. MeshJS’s native Koios provider supplied protocol parameters and cost models. A registered, undelegated arbiter account returned `active=false` despite a confirmed registration. The replay now checks the latest registration certificate before deciding to register. [Provider checks](PREPROD_STATUS.md)

Hosted CI saw Yaci Store freeze at height 4 while the private node advanced. The strict verification job failed before the ledger scenarios. Local clean-checkout verification completed the scenarios. [Hosted CI evidence](https://github.com/datharnu/Debit-rails/actions/runs/48977295671)

On verified Preprod, several replay submissions hit a disagreement between indexed outputs and ledger input availability. The replay waits for consumed outputs to disappear and new outputs to appear in its address queries. A later freeze still received `BadInputsUTxO` and `ValueNotConservedUTxO`. All four scenarios subsequently completed through first lender redemption. Their public receipts and the earlier failure history are documented in [JUDGES.md](JUDGES.md).

## Upstream issue drafts

[Three local issue drafts](docs/upstream-issue-drafts.md) cover the generator dependency mismatch, the cold-start readiness deadline, and Settings minimum ADA for larger application datums. They include pinned versions, reproduction steps, observed versus expected behavior, and our workarounds. They have **not been posted**. Historical measurements above are retained as recorded observations, not presented as fresh benchmark results.

The hosted Yaci failure above is historical. [CI run 49034322889](https://github.com/datharnu/Debit-rails/actions/runs/49034322889) passed for `0102f55`; this does not erase the earlier failure or guarantee indexer readiness on every machine.

## ContractsLibrary extension source audit

The pinned v0.2.0 DAO requires native-asset stake positions; ADA alone cannot satisfy its three-entry position value. Proposal results are supplied by the mint redeemer, so InvoiceFlow must compare the exact options and poll identity. A winning effect requires registered withdrawal credentials, and `am_i_the_winner` alone does not bind the specific disputed amount. These are observed source constraints, not newly reported upstream bugs or completed transaction evidence. Exact inspected files and hashes are in [the audit](evidence/library-extension/source-audit.json). No external issue has been opened.

The first local Settings proof stopped at the SDK's synchronous early-apply guard before any draw. The test had attempted to use an asynchronous rejection assertion around a synchronous throw. The corrected proof separately asserts that SDK refusal and constructs the same early Apply transaction directly to exercise the real validator. These categories must not be conflated with node submission.

The Preprod Settings replay exposed an indexing-wait bug in our runner: known protected reference inputs were placed in the same exclusion set as spent inputs and the address-wait condition treated their continued existence as stale indexing. Setup and token mint were independently confirmed, and the runner was stopped and recovered by rederiving the genuine Settings and empty registry from confirmed transaction seeds and policies. Recovery now reads immutable outputs and explicitly excludes known spends/references for fee selection. This is an InvoiceFlow runner defect, not an upstream library issue.

DAO result binding and timeout cleanup remain design work. The prototype sketches did not reach an end-to-end proof and were removed under the assignment's cut rule; there is no local or Preprod DAO receipt to present. Native-asset staking, required effect registration and protocol-specific output minimum ADA remain source-audited integration requirements, not claimed newly reproduced failures.

The historical Demeter network-magic mismatch now has a [reproduction draft](docs/upstream-issue-drafts.md#4-demeter-configuration-a-purported-preprod-port-returned-preview-genesis), explicitly distinguishing the old private-port observation from the currently working standard Preprod endpoint. It has not been posted; no external issue or support message was sent.

The strict release gate exposed an evidence-classification error in the new test: a 999 ms early-apply interval mapped to a single slot with no valid range. The initial loose rejection assertion accepted this builder refusal. The strict `EVALUATION_FAILED` assertion caught it (24 other tests passed). The corrected helper uses an eight-second interval wholly before application, requires the evaluation error code and retains the attempted unsigned transaction. The original Preprod row is superseded by an explicit appended category correction; its positive proposal/old-draw/apply/new-draw proof remains independently verified. This is an InvoiceFlow test error, not an upstream library defect.
