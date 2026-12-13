# Judge checks

**Current submission entry:** [hosted v2 two-pool walkthrough](https://invoice-flow-odunayo.vercel.app/shared-financing). The original fresh-wallet homepage demo is v1; `/status` and `/verify-receipts` show the original deployment. [Version map](README.md#submission-scope-and-version-map) · [Measured counts](README.md#measured-tests-and-model-coverage) · [Signed ledger costs](README.md#observed-v2-costs-on-preprod)

Historical checkpoints below retain the results and counts for their commits. Current disjoint module totals are 51 v1 compatibility tests, 24 v2 accounting/direct tests, 46 market/pool tests, 31 recovery tests and 23 separately versioned snapshot-pool tests: 175 total, comprising 170 units and five properties. Each property uses 500 samples in the current CI configuration.


The commands below are the executable acceptance checks. Run them from the repository root with Node 22 or newer, Aiken v1.1.24, Yaci DevKit v0.12.0, just, and Gitleaks installed. The receipt verifier uses the hosted Preprod production proxy by default. Set `PREPROD_RECEIPTS` in the shell to point to a complete public manifest.

```sh judge-checks
(cd on-chain && aiken check -D)
(cd on-chain && aiken check -D --max-success 500)
just build
just verify
just verify-receipts "$PREPROD_RECEIPTS"
sh off-chain/scripts/build-hosted.sh
node scripts/business-economics.mjs
```

The four-scenario local proof below comes from the strict ephemeral devnet suite. The hosted receipt page checks the published full-repayment settlement. The CLI verifies all four public lifecycle receipts through first lender redemption. [Hosted settlement verifier](https://invoice-flow-odunayo.vercel.app/verify-receipts)

The four rows below came from the same private Yaci run (network magic 42). Each close was queried again to check its antecedent input, pool balances, marked invoice, payout tags and lender redemption. Raw TEST_USD units are used throughout. The lender column is the amount credited to lender cash at settlement. The last column identifies a private-ledger transaction.

| Scenario | Lender cash credit | Supplier | Protocol fee | Reserve remaining | Local close transaction |
| --- | ---: | ---: | ---: | ---: | --- |
| full | 800140 | 271825 | 8035 | 20000 | `631310afceb04b505593009243ee467ddc3de9bdd51f87c36d49b6d1012e3896` |
| partial | 800140 | 0 | 0 | 14860 | `8f40b590ac3608b396ea3283ee6bf38f8a6fa3113d40a06239bda0f97d29e02e` |
| default | 100000 | 0 | 0 | 0 | `019a50822add5164c4534fa7b7f600cc60535013edebead83378ea789c764549` |
| single-lender | 800140 | 271825 | 8035 | 20000 | `64603bcb7c1be7d37552a04bfeaa858d456b425a87ed6bdcf38bf170e04762e9` |

**Verification**: Expected vs actual payouts match exactly for all 4 scenarios (full, partial, default, single-lender). The settlement waterfall (lender → protocol fee → supplier residual; loss order: recourse → reserve → lenders) is enforced on-chain.

## Local devnet transaction history (full 4-scenario replay)

These IDs came from the disposable Yaci devnet (network magic 42). Rerunning the strict test generates new IDs and prints the exact supplier payment.

| Action | Observed transaction ID |
| --- | --- |
| Register arbiter & prepare seeds | `8ca3b6d5cc2d3172765eecd5e637655703ff4f523734179f48a796ad13b5c5cb` |
| Mint TEST_USD token | `536adb8e0d5404edc7a07c06c98599d519ba1ac938730ee8d255b63783dfb63f` |
| Provide fixture balances | `1a9f793defecec9349c8ee3845f8074c5408806875e769183fefe5d2b650d5ee` |
| Book Settings (ContractsLibrary) | `0ec0d16dcc80cf698e8ee27d3ce2895cb20c8553bc5330169198ba0966fa64b7` |
| Initialize invoice registry | `fe25601344f77d74e433d7c94c4cb65d414ed080b2061c0604d73008141567e8` |
| Credit Settings (ContractsLibrary) | `2ca8a44f9eeb214be4bb377c12be7587b72b839c1c831d2e33ba5a0573d7d108` |
| Propose exposure cap | `3f2afbc0a4b61efca5b2aae8a87672aa8aabcba8a3ac82fc3c7c4ea893a1589d` |
| Apply delayed exposure cap | `de2d002832e99c72036941cb96da4968cd187703ca6c24f0fd8fb5cf79957c2e` |

**Full scenario (face 1,000,000; advance 800,000; buyer repays in full):**
| Stage | Transaction ID |
| --- | --- |
| Initialize empty pool | `ef18722fe0f7ab44780521cbc9229ad944e6d2175b8edd4538a7dd8e2818d715` |
| Contribute protocol reserve | `2dc48ecbfa8fa09e86d7c0b216d6eb73dad1f8419c0b6ef4a4c2554dcdd4e6b6` |
| First deposit | `49504d049c24439013fd51c543d52e02a2ab083e100444dc0d2cfb8fd125433f` |
| Second deposit (second lender) | `dd863d33b92784f8118c76bdd101e6fb9f2afa81f63c9f9c142a1eada55ae9a5` |
| Arbiter freeze (test pause) | `00b13137d0cdb00fee186d49b39ef428bc2fef817eb8ddc5842b570728cc114c` |
| Admin resume (test unpause) | `86572d8a91f4d1e2a47ab90178793e67ab6d468218e470b09f83960206824be9` |
| **Accept payable (buyer signs)** | `76b8f9ffee766d6cc176e1804dff9868f623f9320c2464a2d9998383801dd8d1` |
| **Fund from pool (advance to supplier)** | `80fa72e2547aba483c6196f81863fd67b222727b77210bf2b0ff039f160b3736` |
| Repay (buyer pays) | `27cadbba69563d0119465b6d2b8a8ee86e4bbb3828b6954f81822a8acc1cb5ba` |
| **Close & settle (waterfall)** | `631310afceb04b505593009243ee467ddc3de9bdd51f87c36d49b6d1012e3896` |
| **Redeem (lenders claim)** | `4f4438ad54b8f974bf7d9ee3bde884dde3f000a633f04da85d80963166e860ef` |
| **Invoice marker asset name** | `abce8b1b24a903191016e9a364c1a32d149d2dc6fe58f113e75c36d6474e635d` |

**Partial scenario (face 1,000,000; advance 800,000; buyer repays 715,000):**
| Stage | Transaction ID |
| --- | --- |
| Open pool | `4e74a037d62d27c200a37d7c6987820f6021e63379d3ee5cd7bbdf73f625a3e9` |
| Contribute protocol reserve | `92a70163d9fd74f4d48ca9206f032c2f56b6246b2a9c5543d098bf35b4ca2457` |
| First deposit | `2b269d8ea24c24d034413fe4bcfe5d9ab849a0db912ee5a3a0e9814adceb69ab` |
| Second deposit | `b82ad2533b2175cbe8acbe4b39ef139d7c0757b8182d84abd48f2bbe11e7f3a3` |
| **Accept payable** | `4291b0c42efb812f37019d34b69aae16b1420cf7cb4c44fa00c220ff945142ca` |
| **Fund from pool** | `6822a4a2a614badde40bf7bad88bf7f4c67f8529925d368a64437db1188e569c` |
| Repay (partial) | `8814076e8d825849d61527c0a80ad5d35628579fce7d479ad0b7222823bb9ab4` |
| **Close & settle** | `8f40b590ac3608b396ea3283ee6bf38f8a6fa3113d40a06239bda0f97d29e02e` |
| **Redeem** | `30669fd15ca855833c959bfa0555f949dcbac2c60f9436caddb9ec76d62b5cfc` |
| **Invoice marker asset name** | `340afedcab76e77bdb5fa8254147cc44ec7d9fb81fa08a7bb888a56c65d3784a` |

**Default scenario (face 1,000,000; advance 800,000; buyer defaults — no repayment):**
| Stage | Transaction ID |
| --- | --- |
| Open pool | `3ae202dce7d2756a8dd750cc96e8b4a6ba8eed0be47ac810e9871aa82383e0ed` |
| Contribute protocol reserve | `77011cbff48c219d544ec47d225334fe92fa019478bd641866beb16c1773a334` |
| First deposit | `5678ea4945b01f903fa1a0f86e6b5260fff70d0416773a9089c5a0cc80c1d976` |
| Second deposit | `ebfa522b251d1aaba358043d248dca4021200bfa357141663fff509ea8e033f3` |
| **Accept payable** | `2e4762c450efef9bb1c37928498b1cfcb01be3f88e98fb2beeb7dfe0870d2539` |
| **Fund from pool** | `d5b1e831b2d3c007f887b14c57be488266be0aa3e407a5afc0c77df1704e2056` |
| **Close & settle (loss allocation)** | `019a50822add5164c4534fa7b7f600cc60535013edebead83378ea789c764549` |
| **Redeem** | `7a39bbdfc432e6ab950b549b0d6cd2adee447b2b61f950d3fa522e1459ad6953` |
| **Invoice marker asset name** | `7c5b53a6fa3ea983a68441c06219e9d85b9f44ab88642ba2c092b55a4b7a791c` |

**Single-lender scenario (face 1,000,000; advance 800,000; single lender, full repayment):**
| Stage | Transaction ID |
| --- | --- |
| Open pool | `6f14b272db84a2b33ab63bcdfc8e14c0411cb7c034c00d2924dc6aa927c2394d` |
| Contribute protocol reserve | `9538d60a14b9d5b4bd2c4bffd4da4b49ad0bcecd1e3603e39fec2b37d7a5be69` |
| Deposit | `87d1d227a1cffdddfd8c13948c36ce03f1c1c04cce4ed7fd99938e19b0454229` |
| **Accept payable** | `7de8d75f18813d10df9b437768d91eef849ef008e5debe7ed4b696fef5ff934e` |
| **Fund from pool** | `2a32a592d1bbeef1413baae819fad40d246f95043364df7af35e88e0cb7a9c42` |
| Repay | `c605bad0fb94b17815bc65f41eb6c04254e986272d6f9325ead4e7dec09d7a78` |
| **Close & settle** | `64603bcb7c1be7d37552a04bfeaa858d456b425a87ed6bdcf38bf170e04762e9` |
| **Redeem** | `b72c8d9c50de931d5dc81fa08082e6a3db7ded4c84d4c3fd8bf46c3e47fcf2d4` |
| **Invoice marker asset name** | `c4d4513990c2e022679ca51140433ce4c31cbe628805d8ae1e44cc813928de01` |

At funding, each supplier receives 720,000 TEST_USD units after an 80,000-unit holdback. All four markers in this private run share invoice policy `76e35d974a9c3c5804da1444a21d606ca1dade4e304bb9ed54a357ee`. The marker identifies an invoice within that policy. ADA for fees and minimum outputs is accounted separately.

## Public Cardano Preprod transactions

All four scenarios completed on **Cardano Preprod (network magic 1)**. The receipt verifier checks the acceptance-to-funding input, buyer payments, exact settlement balances and the first lender redemption from chain data. [Four verified receipts](evidence/preprod/receipts.jsonl)

The initial full run stopped after close. The first lender’s redemption was later recovered from the original pool. A separate earlier run stopped at arbiter freeze with `BadInputsUTxO` and `ValueNotConservedUTxO`.

| Preprod scenario | Acceptance | Funding | Repayment | Settlement | First lender redemption |
| --- | --- | --- | --- | --- | --- |
| Full repayment | [Accept](https://preprod.cardanoscan.io/transaction/7b3ed22b47120a28eaa92eb26a424acc10493bf1e48ba22a64a68f970858f7ce) | [Fund](https://preprod.cardanoscan.io/transaction/70096787f0c2cc0526d7ca8012e154d6d2bfcf8ffaefe83bef91a43dbfecc253) | [Repay](https://preprod.cardanoscan.io/transaction/f68e528084ee3f39023e89fc6836ad662a51af2cd8dc101649a2e7295b80be21) | [Settle](https://preprod.cardanoscan.io/transaction/51850d03128ba062037df8536939e2aa010a0732d8e78f6d690edca655ec262e) | [Redeem](https://preprod.cardanoscan.io/transaction/5167732e66f166b29f9963554ff7190a17875f5e8f963986b10ff96be7a1576f) |
| Partial repayment | [Accept](https://preprod.cardanoscan.io/transaction/c010de2c165598b2e82c857316b9c7b76a978303fc53500ffc44242b49286d60) | [Fund](https://preprod.cardanoscan.io/transaction/2d6a8fdadac5d66017b0523fc7e3cf0f5328cd05fcf1d07249736211af007098) | [Repay](https://preprod.cardanoscan.io/transaction/1a1a780d8cf1c73572489571e9b4583acc7adb4318ca621cb615c3984ce0755e) | [Settle](https://preprod.cardanoscan.io/transaction/01e650e4ef73c76c9e5f0e36a7c3486fd74a949543f95e3795bbc7097159a6e4) | [Redeem](https://preprod.cardanoscan.io/transaction/7c42e566a00c808579ece404c36431a2de6c9c7ce48d8484250988c417fd98fa) |
| Buyer default | [Accept](https://preprod.cardanoscan.io/transaction/966494a77d60691996337e8f896d1182b54af583ee76d06e7b6f41eab61cb6c5) | [Fund](https://preprod.cardanoscan.io/transaction/dda4ec62c8091e5cfc423a087c64bb9c2d9eca3f00ba5e38472e9d0cc3923130) | No payment | [Settle](https://preprod.cardanoscan.io/transaction/3a674eddd807b10de0ae551c53cb5440800df8e97c3c9a37f5a541aedc6e88f4) | [Redeem](https://preprod.cardanoscan.io/transaction/9d17ec8ad8c452d943fd42cd72e553302c359df317231fb8e336dba9155e9be9) |
| Single lender | [Accept](https://preprod.cardanoscan.io/transaction/c7cd3022ccb3a58bc5a4bc4ed2d74822b491aa30803b38d1ac1137f8a76bc5fe) | [Fund](https://preprod.cardanoscan.io/transaction/e88ef9187811f7cd2b44fe559d02c38c3891bdeb7a47b4739c29169a0878e21e) | [Repay](https://preprod.cardanoscan.io/transaction/6d61411ca6c98320dd0925b9fb0438b1bc6b612fba31ad83238da75302b89258) | [Settle](https://preprod.cardanoscan.io/transaction/0c34e9ea8ee0495daabc8ac33113759879d62cea1337e6972f1400e9ecb8c049) | [Redeem](https://preprod.cardanoscan.io/transaction/052461250532392c9aa780d41ca80408c7a4ed8a8d77a5ac6c85efda4ae403af) |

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
| Register arbiter and prepare seeds | [`94545042689925c89e81816ecfb115aced361361fae06127e60223c836751ff4`](https://preprod.cardanoscan.io/transaction/94545042689925c89e81816ecfb115aced361361fae06127e60223c836751ff4) |
| Mint TEST_USD | [`1f88202abd445c09834e93c4ac92de384fe083d23a7da5ebc44fcea4a03c268b`](https://preprod.cardanoscan.io/transaction/1f88202abd445c09834e93c4ac92de384fe083d23a7da5ebc44fcea4a03c268b) |
| Distribute fixture balances | [`e20ac1017890135c5c67abbb4dc796cbf2e1c23a31992af4b35c888a5ed95b80`](https://preprod.cardanoscan.io/transaction/e20ac1017890135c5c67abbb4dc796cbf2e1c23a31992af4b35c888a5ed95b80) |
| Launch invoice-book Settings | [`829c4d3c1ef453b5cf0e078bf796af2b9181fa6c653af4410e7452ca5796bb64`](https://preprod.cardanoscan.io/transaction/829c4d3c1ef453b5cf0e078bf796af2b9181fa6c653af4410e7452ca5796bb64) |
| Initialize invoice registry | [`c8f826af8b8bc512224345745b1540ce96df990f54a020b3f96432d9dd5dda69`](https://preprod.cardanoscan.io/transaction/c8f826af8b8bc512224345745b1540ce96df990f54a020b3f96432d9dd5dda69) |

Public provider setup and operator replay steps are in [PREPROD_STATUS.md](PREPROD_STATUS.md).

The new three-scenario run confirmed the registry and credit Settings mint, then stopped before proposing the cap with the sanitized evaluator label `evaluate`. A fresh read-only proposal build succeeded. Reuse then stopped before first pool construction because the copied book Settings policy had 58 hexadecimal characters. Reading the 56-character policy prefix from the confirmed Settings asset corrected the configuration. The retry used the already-applied cap and created fresh pools. [Earlier cap application](https://preprod.cardanoscan.io/transaction/415300b67423bb63e0e88915554f9ba2cdd7ea189efdf41400c5edc558c99174)

## Clean-checkout result

At core commit `de49f10`, `just verify` exited 0. The full ledger run passed 12 tests across five files in 575.38 seconds. The four-scenario case took 181.227 seconds. A separate 500-sample run passed 49 Aiken tests, including three properties, with zero warnings. Chrome exercised all four frontend role selectors on loopback. In that earlier run Demeter’s configured port answered the authenticated genesis check with network magic 2 (Preview). Preprod requires magic 1. The deployment guard stopped before signing.

The updated replay code passed the strict clean-checkout local gate with 12 off-chain tests in 576.40 seconds. A public setup-only file was correctly rejected by the four-scenario receipt verifier.

The first single-lender attempt stopped before pool creation with `Need a separate test ADA seed UTxO above 6 ADA`. The retry prepares distinct ADA-only seed and collateral outputs from the buyer’s existing test funds when fewer than two suitable outputs are available.

The split and pool initialization confirmed. The reserve submission then returned `REJECTED` with `InsufficientCollateral`, `NoCollateralInputs` and `BadInputsUTxO`. The retry rederived the pool from its public initialization inputs and marker, required the original output to remain untouched, and rebuilt the reserve transaction against the current wallet and ledger state. [Pool initialization](https://preprod.cardanoscan.io/transaction/7e1a539c74629701b8d6848cbdbf6acd3ef6000ae97704dde9f284bc3dd2144c)

## Final-polish hygiene observations

On 13 December 2026 (Shanghai), all 45 unique README links opened in a fresh signed-out Chrome context with successful HTTP responses and no detected access challenge. [Per-link results](evidence/final-polish/readme-links.json). This checks public access, not every interactive action on each page.

[Recorded author and committer timestamps](evidence/final-polish/commit-dates.json) for the refs inspected before the final-polish commit fall within 10 December 12:00 UTC–13 December 18:00 UTC. Timestamps do not prove when work was authored or resolve kickoff eligibility. [Published coding window](https://alwaystrue.io/hackathon). The latest inspected pushed UI commit, `0102f55`, has [successful CI](https://github.com/datharnu/Debit-rails/actions/runs/49034322889); that workflow runs `just verify` and the browser build, not the entire submission gate.

The user identified the supplier wallet as the wallet used for the hosted faucet. Its local public address held **9,836.984050 tADA** at 2026-12-12 23:16:53 UTC on Preprod magic 1. [Read-only balance observation](evidence/final-polish/supplier-balance.json). The production secret was not retrieved or compared, so the hosted identity is based on that user report. This is a shared replay supplier wallet, not an isolated faucet wallet; separate it before production use. No real funds were spent for these checks.

## Phase 1 shared receivable financing

The v2 registry and receivable validator allow two direct lenders to fund one
buyer-approved payable under one lifetime principal limit. Run `just build` and
`just v2-verify-receipts` for a read-only check of the public manifest. The SDK
entry point exports `ReceivableContract`; `just v2-preprod-replay` submits the
test-wallet lifecycle. [Specification](spec/receivable-v2.md) ·
[Public manifest](evidence/v2/preprod.jsonl) ·
[Validation record](evidence/v2/validation.json)

Amounts below are raw TEST_USD units. Loss includes unpaid contracted income.

| Scenario | Lender A paid | Lender B paid | Aggregate claim loss | Settlement |
| --- | ---: | ---: | ---: | --- |
| full | 510000 | 306000 | 0 | [Transaction](https://preprod.cardanoscan.io/transaction/c5200d007452e0ebf818f44745fdeaa68ca01628a6a04c37b5b0bdd203901657) |
| partial | 450000 | 270000 | 96000 | [Transaction](https://preprod.cardanoscan.io/transaction/2c789465a843cb1cab4df854767ba6285b0fcf74475838630b3bd845fdfc3c2e) |
| default | 75000 | 45000 | 696000 | [Transaction](https://preprod.cardanoscan.io/transaction/b5c3c200f145e4c717123984aa26646b23830b459e63648d5cb12406115972bf) |

The short-payment case consumes 80,000 of supplier holdback and 40,000 of reserve.
It pays no protocol fee. The full-payment case returns 40,000 unused reserve to
the buyer and pays the supplier 256,000 at close, in addition to the 720,000
received at draw. The default case pays lenders only from holdback and reserve.

The final Aiken run passed 75 tests, including five properties with 500 samples
each. The off-chain suite initially passed 18 of 19 tests and exposed a missing
brace in a generated parity test. After correction, all 15 offline tests passed,
including 192 compiled Aiken comparisons. All four ledger integration tests
passed. An additional focused concurrency run passed in 37.69 seconds and six
tampered ledger receipts were rejected.

The proof uses synthetic invoices, test assets and four payment credentials
controlled by the runner. Lender B uses a second account under the financier's
mnemonic. The v2 financing path accepts direct lender wallets. Integrating
existing v1 pools requires a separate adapter. The ledger proof uses two lenders,
while the 32-claim accounting bound still needs maximum-size transaction tests.
Unfunded expired invoices have no cancellation transition, and reserve supplied
to an invoice that never funds can remain locked. [Recovery record](evidence/v2/recovery.json)

The Preprod simultaneous race confirmed one funded claim after both signed
submissions were accepted by the endpoint. [Winning draw](https://preprod.cardanoscan.io/transaction/31a26ee9cc742a54bacca895bb7014fccfa500c9248d7153a7d5aefd7f093baf) ·
[Settlement](https://preprod.cardanoscan.io/transaction/877cc09669116515a05de3baec8c6986c8cd0e88772ef0d3aa0ac4dd33414990).
Two independent invoice draws also confirmed after concurrent submission.
The read-only verifier checks both input lineages and scans for open financed
invoices under this v2 deployment. [Verification output](evidence/v2/preprod-verification.jsonl)

## Milestone 2: two pools, one receivable

The new `receivable_market` and `receivable_pool` validators compose two independent liquidity pools with the shared invoice capacity. Existing v1 and direct-v2 script hashes remain unchanged. Both pools derive their own utilization quote from authenticated ContractsLibrary credit Settings; the invoice enforces the aggregate principal limit. Supplier consent, cash debit, holdback backing and both state continuations are atomic.

The local Yaci proof covers full repayment, short payment, default, a simultaneous race for one invoice and two concurrent independent invoices. Its independent verifier checked six settlements and 15 LP redemptions, with zero remaining pool cash, shares or active loans. A separate fresh-fee-UTxO regression repeated the full-payment, race and independent-invoice paths. [Local verification](evidence/milestone-2/devnet-verification.json) · [Validation record](evidence/milestone-2/validation.json)

Aiken passes 121 tests: 116 unit cases and five properties run with 500 samples each. The cross-language suite compiles 229 cases, including 32 new partial-advance quote comparisons; three focused pricing tests preserve the legacy exact-advance default. The shared invoice UTxO serializes that invoice's draws, and each pool permits one active loan. Separate invoice/pool pairs can proceed concurrently. No maximum-size 32-claim budget is claimed.

Run `just pool-verify-receipts` to read the public Preprod journal. It checks invoice lineage, authentic pool cash debits, capacity, supplier proceeds, exact settlement allocations, receipt consumption, collection and LP redemption. It does not independently reconstruct historical quote time or establish a mainnet security audit. All invoices and assets are synthetic; the runner controls all four payment credentials. [Architecture](spec/receivable-v2.md#milestone-two-pool-integration)

The final strict local off-chain gate passed 23 tests across 10 files in 1,287.14 seconds, including all five ledger integration files. A supplemental malformed-receipt collection test passed. Four tampered pool receipt records were rejected by independent verification. [Negative checks](evidence/milestone-2/receipt-negative-checks.json) · [Setup recovery observations](evidence/milestone-2/recovery.json)

The milestone 2 Preprod deployment uses registry/market policy `9fa1b27de525465300d64a1711b75e0ed35ac0e63f8e6aed881dc0b7`.

| Pool | Script policy | Address |
| --- | --- | --- |
| A | `e01ee4c85d298c7b9bfff6ff3b0c77959f9a1ba593599192ade65bfa` | `addr_test1wrspaexgt55cc7umllm07wcvw72elxsm5kf4nyvj4hn9h7sgy4wpk` |
| B | `d7065daeb66905c68f58b6f2e1b8d5f957b269d71f8c2b810182ca56` | `addr_test1wrtsvhdwke5st350tzm09cdc6hu40vnf6u0cc2upqxpv54sg580yx` |

All three two-pool Preprod cases completed through collection and full LP redemption. Raw TEST_USD claim payouts are:

| Scenario | Pool A claim paid | Pool B claim paid | Close |
| --- | ---: | ---: | --- |
| full | 500063 | 300028 | [Transaction](https://preprod.cardanoscan.io/transaction/09b079d7e888b9f102a8d0fa696b5ace0fefc05f1d729bbd1038ce1c0a3e649a) |
| partial | 450005 | 269995 | [Transaction](https://preprod.cardanoscan.io/transaction/5fc46cfa3130f3c96137d2df03b817c648a9a3475045e352616cbf2a4215bae6) |
| default | 75000 | 45000 | [Transaction](https://preprod.cardanoscan.io/transaction/8205e73a6599343eb432e6a44328a75fef22c0cd5b153e7d7cc9283e252353d0) |

[Public replay journal](evidence/milestone-2/preprod.jsonl) · [Independent verification](evidence/milestone-2/preprod-verification.json) · [Observed transaction costs](evidence/milestone-2/costs.json)

The pool race confirmed one 300,000-unit draw from two simultaneous competing submissions; the rebuilt excess draw was rejected. [Winning draw](https://preprod.cardanoscan.io/transaction/60f59e05aa1349b51fc7f872f3b9bbb55b660ef549bdca49a76b8bb0e32b521c). Both independent invoice/pool draws confirmed: [A](https://preprod.cardanoscan.io/transaction/108e403106d05c5390682e3d4e34d637504e3b0b91164ce660ca8b4fe864f811), [B](https://preprod.cardanoscan.io/transaction/a0fc5a3f23e1e36b0aa944e95790826f67b53f06def233f52d8801a12913d485).

Final independent Preprod verification passed six settlements and 15 distinct LP redemptions. Both pools have zero cash, zero shares and no active loan; the market has zero open financed invoices. Milestone 2 is complete for the documented testnet scope.

## Judge-facing completion and recovery

The local `/shared-financing` page presents the recorded two-pool lifecycle, all repayment outcomes, capacity, collection and redemption, and runs the independent ledger verifier in the browser. Its separate operator panel uses connected-wallet authorization and retains pending hashes across reloads. [Rehearsal and exact scope](JUDGE_WALKTHROUGH.md)

A separately deployed recovery validator confirmed an unfunded-expiry refund of exactly 40,000 TEST_USD units to the buyer. [Refund transaction](https://preprod.cardanoscan.io/transaction/336c42135203674e62402b2462680f587b786946a285a2be75c26d91ec34f6fd). The terminal marker and minimum ADA remain; old deployments keep their original expiry restriction. Run `just verify-expiry` for the independent check. [Public recovery journal](evidence/judge-ready/expiry-preprod.jsonl) · [Verification](evidence/judge-ready/expiry-verification.json)

A setup bookkeeping failure and overlapping wallet operations exposed reference and collateral selection hazards during this additional proof. The existing market reference was restored at its script address in [this transaction](https://preprod.cardanoscan.io/transaction/3cdf7bc43d0646f2bfde0bd8324ee81d76e15690ace1cd24f7fb416e8bc3f656). The refused reserve transaction's collateral was already consumed by that confirmed transaction; only after establishing that it could not land was the reserve rebuilt against the existing invoice. Its reserve was then refunded successfully, without a duplicate loan or invoice.

The readiness pass passed 152 Aiken tests (147 units and five 500-sample properties), 19 focused offline tests including 229 compiled parity cases, library/web typechecks and the production frontend build. Existing validator bytes remain identical. Mobile browser verification checked six settlements and 15 LP redemptions with no open loans or financed invoices, and all three walkthrough scenarios were exercised without horizontal overflow at 390px. [Validation record](evidence/judge-ready/validation.json) · [Scanner finding review](evidence/judge-ready/secret-scan-review.json)

## Selected mutation evidence and signed ledger costs

The [fresh measurement](evidence/judge-ready/measured-tests.json) repeats all 152 Aiken tests. The [mutation harness](scripts/check-security-mutations.py) checks the passing baseline, makes one change per disposable copy, and requires the named test to fail. All five selected mutants were caught: principal capacity, supplier consent, pool quote, allocation conservation and expiry maturity. Deployable sources remained unchanged. [Report](evidence/judge-ready/security-mutations.json). This is a selected sample, not exhaustive mutation coverage or public malicious-transaction replays.

The [ledger cost read-back](evidence/milestone-2/ledger-costs.json) uses confirmed signed transaction bytes, charged fees and summed redeemer budgets. It differs deliberately from the earlier unsigned builder-size journal. `just pool-costs` reproduces the measurements through a compatible Preprod proxy. No maximum-capacity transaction benchmark is claimed.

## Separate Settings snapshot extension

The original primary market pools already authenticated current credit Settings; the new `receivable_snapshot_pool` adds a full parameter snapshot to its own loan ABI. It is a separate Preprod deployment, not an upgrade of original pools or their browser operator controls. The actual upstream Settings mint/propose/apply scripts execute in the replay. The positive public verifier checks exact Settings reference lineage, proposal/application validity metadata, a pre-delay old-parameter draw, an activated new-parameter draw, unchanged original terms through collection, settlement and two LP redemptions to idle zero balances.

[Completed Preprod journal](evidence/library-extension/settings-preprod.jsonl) · [Independent result](evidence/library-extension/settings-preprod-verification.json) · [Ten signed ledger cost measurements](evidence/library-extension/settings-ledger-costs.json) · [Current 175-test measurement](evidence/library-extension/measured-tests.json) · [Six sampled mutations](evidence/library-extension/security-mutations.json). Run `just verify-settings-snapshot` and `just settings-snapshot-costs`. [Before-activation draw](https://preprod.cardanoscan.io/transaction/8238d96942f5427d3b76e90d5aef22c24044fb4f10716a24e680adfda675e095) · [After-activation draw](https://preprod.cardanoscan.io/transaction/08815fd4e43397a945204634a79094e4047697656c2593962466cf4899f8d8a8).

The corrected local early-apply check requires validator evaluation without submission; the original Preprod attempt was an invalid-slot builder refusal and has an appended category correction. Confirmed Preprod proposal/draw/application lineage proves the activation behavior. The over-cap check is a builder refusal. The fixture uses one controlled credential for all roles and does not prove independent governance. DAO remains **not built** under the cut rule; its bounded bond design is documented without partial imports. Vesting is skipped because no genuine staged-release requirement exists. The funded auction and other financial products remain unbuilt roadmap.

The corrected final `just verify` exited 0: 175 Aiken tests and 25 off-chain tests across 12 files, with no skipped tests in the mandatory fresh-chain stage. Its off-chain stage took 1,353.96 seconds. [Release record](evidence/library-extension/validation.json). The earlier classification failure is retained as a resolved test error, not hidden as a passing validator rejection.
