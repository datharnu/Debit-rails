# ContractsLibrary composition extension

Status: the separate Settings-snapshot lifecycle is confirmed on Preprod and independently verified, including both redemptions. DAO is not built under the cut rule; vesting is skipped. Funded auction and the rest of the financial-product roadmap are outside this assignment.

## Settings audit and version boundary

Primary `receivable_pool` already calls `credit.read` for deposits and draws. `credit.read` resolves the pinned ContractsLibrary Settings NFT and reads only `current`, with parameter validation. Draw enforces advance/exposure caps, recourse, origination and income-share fees, utilization curve and pause; `receivable_market` also reads the separately authenticated protocol-pause Settings. Existing claim amounts are immutable and collection does not reprice them. Existing v1 has equivalent credit Settings use.

The new `receivable_snapshot_pool` preserves the market's action ABI and composes with a freshly created market invoice. It extends its own loan record to `(invoice, claim, applied_parameters)` and records the entire authenticated current credit parameter record at draw. Later Settings updates cannot change this snapshot. The old pool's encoding and compiled source remain untouched. Pool collection continues using the immutable claim and terminal invoice, never current pricing.

Acceptance proof: launch real library credit Settings with positive delay; deposit in two separate new snapshot pools; propose a changed exposure cap/fee; before apply, new draws use old current values; attempting early apply fails actual library validation; after delay apply the change using the real library; a second fresh draw is priced under the new record; the prior loan's snapshot is unchanged. Repay, close, collect and redeem both. Verify historical Settings input lineage, original/current/pending data, claims and snapshots, payouts and signed ledger costs independently.

## Bounded court design (not built until end-to-end proof)

A newly versioned invoice must agree at funding to a separate fixed dispute bond or a precisely segregated portion of supplier residual. Recourse required to satisfy lender claims cannot become discretionary court property. No existing loan is enrolled. Buyer or supplier can challenge within a fixed window, supplying only an evidence digest. External document truth is not established by hashing.

The dispute must atomically mint the real ContractsLibrary proposal NFT, consuming a genuine court stake position. The escrow checks the resulting proposal datum field by field: exact thresholds, phase durations, start time, Draft amount, and two exact invoice-specific effect hashes. It binds the proposal token name from the consumed stake reference and preserves it in dispute state. Arbitrary pre-existing polls cannot approve the escrow.

Options are exact return of the named contested amount to supplier or buyer. Both effects pin the court proposal policy, exact escrow identity, amount, recipient and option. They call the library `am_i_the_winner` and require consuming the matching escrow in the same transaction. The escrow verifies the selected effect and the exact payout; no unrelated claim or reserve is changed.

A fixed court-token mint authority distributes a test native asset to independent payment credentials in the demonstration. It is a concentrated test-token court, not independent decentralized arbitration. Buyer/supplier must not receive voting units in the fixture; token-weighted eligibility itself cannot establish real-world independence or prevent subsequent token transfers without an additional permissioned stake gate. The implementation must state this limitation rather than claiming conflict-proof governance.

The library uses strict winning tally at or above `execute`; ties/zero votes/insufficient votes have no result. Phase durations and thresholds are pinned for each escrow so Settings changes cannot strand active cases. Effect credentials must be registered before creating a poll. A no-result closure must settle the bond by the pre-agreed default, while a separate hard terminal timeout must permit recovery if a draft never advances or no one tallies. The fallback must not require a successful winning effect. Design the late-close versus fallback race around one escrow UTxO, with exact boundaries and one terminal successor.

Mandatory cases: correct/malicious proposal fields, wrong poll identity, nonwinner effect, reused effect, wrong recipient/amount, missing library mint, missing stake, quorum/tie/no votes, abandoned draft, untallied votes, timeout/late-result contention and preservation of independent lender exits. Real library validators must execute in local and Preprod transactions before describing this as built.

## Vesting decision

The pinned library provides linear beneficiary claim and locker cancellation after a recovery time. Current InvoiceFlow has a point-in-time repayment waterfall, not a customer-agreed staged-release schedule. Inserting vesting merely to increase library usage would delay funds without an established requirement. Skip it in this build unless the dispute design establishes a genuine staged obligation and separately specifies beneficiary, start/end/recovery, rounding and cancellation. No decorative import.

### Proposed court scope (not built)

Use a separately funded **20,000 TEST_USD supplier performance bond**, additional to recourse and invoice reserve. It is enrolled only while the referenced invoice is freshly accepted, with no claims or payments, and requires buyer and supplier funding consent. Its identity is a seed-minted one-shot BOND token. This is a new sidecar contract for new invoices, not a change to the old market. No pool state is consumed by court operations. The court can move only this bond to supplier (option 0) or buyer (option 1). It cannot touch recourse, invoice payments, reserve, shares or lender claims.

The marker mint requires both funding signatures and exact placement in a script output. The new escrow fixes the marker policy, invoice, denomination, amount, parties, court proposal policy, stake policy, thresholds, durations, option effects and challenge/hard-recovery deadlines in immutable parameters. No datum supplies a policy trusted as authority. Two invoice-specific effect scripts are parameterized by the independent marker policy and proposal policy, avoiding cyclic script hashes. Each finds the single BOND input and enforces the exact named recipient, amount and token-bound payout tag before approving closure.

Only buyer or supplier may open a dispute. It consumes the Open bond and real stake position, mints the library's poll, checks every poll field and records the exact poll ID/start in the Pending bond. The creator can be an independent court position owner co-signing this transaction. Permissionless settlement must either close that exact poll with its qualifying winner and matching effect before hard recovery, or close without a result and pay the pre-agreed default (supplier). After hard recovery, the bond defaults to supplier without requiring progress of an abandoned poll. A late effect must not require consuming the already recovered bond to end the poll; any such design must instead leave the late poll as a documented cleanup limitation or provide a no-fund approval path that cannot recreate a bond. The escrow must choose exact nonoverlapping boundaries for court settlement versus timeout. Test cleanup and eligible court stake withdrawal as part of completion.

A test court uses three independent fixture credentials with equal native-token stakes and no grants to the invoice parties. Thresholds and total issuance must be recorded; the threshold applies to absolute token units, not one-person-one-vote. Test-key control and fungible-token transferability remain concentrated trust assumptions. They cannot establish truth of delivery or legal validity, and no independent governance claim is made.

### Cut decision

DAO remains **not built** for this release. Initialization, exact poll/effect binding, hard-timeout cleanup and eligible stake exit have no complete local and confirmed Preprod lifecycle. Initial sketches were removed; no application DAO imports or deployment claims remain. This design records requirements for a later build, not demonstrated behavior. Vesting is skipped for lack of a genuine staged-release requirement.

## Evidence classification correction

The original Preprod early-apply attempt had no complete validity slot and therefore counts only as a builder refusal; its journal has an explicit superseding category correction. The corrected local replay uses a slot-valid eight-second interval before activation and requires actual evaluator failure with the attempted unsigned transaction retained. The independently verified Preprod proof is the confirmed proposal, pre-delay old draw, delayed apply, new draw, unchanged old snapshot, collection and redemption lineage. No node-submitted early-apply attack is claimed.
