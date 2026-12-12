# Judge checks

| Claim | Command | Expected evidence |
| --- | --- | --- |
| Compiled validator and typed SDK | `just build` | Aiken writes the CIP-57 blueprint and TypeScript compiles. |
| Registered payable terms, duplicate rejection, and one advance | `CARDANO_INIT_REQUIRE_DEVNET=1 just test` | Aiken validator checks and the local InvoiceFlow flow pass. The integration case emits its Settings, registry, acceptance and funding transaction IDs. |
| Start the browser console | `just frontend` | Vite serves the role views locally on port 4173. When configured, the server proxies requests to Demeter Preprod. |
| Check the sponsor service and network | `just preprod-check` | After the runner supplies a valid port key, Demeter returns the genesis data for preprod (network magic 1). |

## Core verification

Run `just verify` from the entry root with Node 22, just, Aiken v1.1.24 and Yaci DevKit 0.12.0 available. It runs the build and strict ephemeral devnet suite. The local harness signs synthetic transactions, waits for inclusion, and checks actual outputs against predetermined fixtures. The bundled scaffold also runs its two three-minute Settings waits. To repeat the randomized checks with 500 samples per property, run `cd on-chain && aiken check -D --max-success 500`.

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

Setup transactions from the first deployment attempt were located independently through Demeter and Koios. These transactions establish setup progress. Settlement requires a separate confirmed close for each scenario.

The full-repayment scenario reached a confirmed close. The public funding and close datums show a lender cash increase of 800,140, supplier payout of 271,825, protocol fee of 8,035, and reserve remaining of 20,000 TEST_USD. The replay stopped before lender redemption and did not produce a complete scenario manifest. A later run confirmed both lender deposits, then the submission backend rejected arbiter freeze with `BadInputsUTxO` and `ValueNotConservedUTxO` after its inputs were visible to the address index. The later run produced no complete scenario receipts.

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

## Run the public replay

1. Copy `.env.example` to the ignored `.env.local`. Select a provider using [Preprod configuration](PREPROD_STATUS.md) and run `just preprod-check`. Run `just frontend` from a second terminal. Keep the provider key and all wallet mnemonics private.
2. For a **new deployment**, configure three distinct disposable Preprod-only signing wallets. The buyer supplies faucet tADA for fees, collateral, seed outputs and the test-wallet outputs. Use multiple UTxOs, including one suitable for collateral. The local harness funded this wallet with 1,010 test ADA. Public funding requirements vary with protocol parameters. A dry wallet cannot deploy. Run `just preprod-replay`. The driver verifies network magic 1 before signing, registers the arbiter if necessary, applies a delayed Settings proposal and waits for maturity in the partial and default cases. It writes confirmed public metadata incrementally to `preprod-run-*/receipts.jsonl`. A new invocation creates an independent deployment.
3. Set `INVOICEFLOW_PREPROD_DEPLOYMENT` to a receipt's public `book` object, `INVOICEFLOW_PREPROD_POOL` to its `pool` object and `INVOICEFLOW_PREPROD_TREASURY_ADDRESS` to its treasury address. Restart the frontend. Review a quote in the supplier wallet before signing. Input and output values are raw test-token units.
4. To **verify existing receipts**, use the provider key and the published receipt file with `just verify-receipts path/to/receipts.jsonl`. The verifier reads confirmed inputs and outputs. No signing wallet or new transactions is needed.

## Clean-checkout result

At core commit `de49f10`, `just verify` exited 0. The full ledger run passed 12 tests across five files in 575.38 seconds. The four-scenario case took 181.227 seconds. A separate 500-sample run passed 49 Aiken tests, including three properties, with zero warnings. Chrome exercised all four frontend role selectors on loopback. In that earlier run Demeter’s configured port answered the authenticated genesis check with network magic 2 (Preview). Preprod requires magic 1. The deployment guard stopped before signing.

The updated replay code passed the strict clean-checkout local gate with 12 off-chain tests in 576.40 seconds. A public setup-only file was correctly rejected by the four-scenario receipt verifier.
