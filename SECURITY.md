# Security evidence

InvoiceFlow and its upstream ContractsLibrary dependencies are **unaudited**. Tests below validate specific controls. Run `cd on-chain && aiken check -D --max-success 500` for the Aiken regression and property suite. Run `just verify` for ledger-level enforcement. Negative fixtures start from a passing case and change the indicated condition.

| Attack or fault | Enforced control | Regression that exercises it |
| --- | --- | --- |
| Assign two advances to the same payable in this registry | Permanent bounded digest registry, one NFT per digest, one Accepted → Funded transition | `reject_duplicate_payable`, `funded_invoice_cannot_be_funded_twice` |
| Mint an extra marker or burn the existing one | Mint set must contain exactly one expected asset with quantity +1 and the authentic registry input | `reject_marker_over_mint`, `reject_marker_burn`, `reject_unbacked_marker` |
| Change the signed face amount in the continuation | Require exact terms in the marked output | `reject_changed_funded_face` |
| Credit a payout twice or redirect it to a different invoice | Require one exact output tagged by pool policy, invoice marker and role. Withdrawals bind the consumed pool reference | `unique_tag_pays_once`, `reject_duplicate_payment_tag`, `reject_other_invoice_tag` |
| Use pool maintenance to finance an invoice | Invoice validates the authentic pool input’s Draw redeemer. Pool verifies the authentic Accepted input, supplier consent and both state transitions | `matching_partner_draw`, `reject_pool_action_substitution`, `reject_missing_supplier_consent` |
| Borrow past the buyer cap | Each buyer pool permits one outstanding loan and checks principal against authenticated Settings | `accepted_draw_at_cap`, `reject_buyer_cap_one_unit_low` |
| Build against a stale state output | Spend the exact pool reference once. Concurrent users re-read and re-sign. One independently funded buyer shard serializes its draws | `contributed_reserve_is_backed`, `reject_stale_pool_reference` |
| Add token dust, drain min-ADA, or claim unbacked reserve | Check exact native asset set and balances against the datum, preserve locked ADA and permit payer-funded min-ADA increases | `reject_unrelated_token_in_vault`, `reject_lovelace_siphon`, `reject_datum_overstating_reserve` |
| Change the draw time or force early default | Require finite draw interval before maturity, cap it at 120 seconds, and allow shortfall close only after due | `reject_time_range_crossing_due_date`; `reject_close_before_maturity` and `maturity_allows_default_close` |
| Repeated small deposits or rounding create value | Floor new shares and redeemable value, disallow zero-share purchases, round recourse up. Require one loan to close before repricing shares | `shares_and_cash_limit`, `recourse_rounds_up`, `locked_outstanding_cannot_be_withdrawn` |
| Grow the datum without bound | 64 lifetime markers per registry, 32 live positions and one active loan per pool. Typed keys and fixed-size digests | `reject_registration_at_capacity`; `existing_lender_can_deposit_at_capacity` and `reject_new_lender_at_capacity` (only the depositing lender key changes) |
| Unauthorized freeze or withdraw funds using the arbiter | Require the configured script credential, zero withdrawal and arbiter key signature. Registration uses the library’s certificate predicate | `arbiter_approves_freeze`, `reject_unsigned_freeze`, `reject_nonzero_withdrawal`; private ledger registers, freezes and resumes |
| Divert repayment, reverse loss order or create negative payouts | Split actual escrow and reserve once using integer arithmetic. Pool token balance backs lender and reserve amounts | `waterfall_conservation`, `waterfall_priority`, `waterfall_nonnegative`; four independent expected payout fixtures in the ledger replay |

Remaining risks include compromised or colluding keys, external double assignments, delayed close, capacity denial by small deposits, and incorrect deployment identification. Verify the official pool and book policy IDs before signing. Deployment evidence and production limitations are in [JUDGES.md](JUDGES.md) and [LIMITS.md](LIMITS.md).

## Security roadmap — not completed controls

The submitted code and ContractsLibrary dependencies are **unaudited**. Passing tests and public replays do not constitute a security audit or readiness to hold real funds.

| Work before production | Intended scope and completion evidence |
| --- | --- |
| Independent audit | Review validators, off-chain builders, Settings and authorization composition, deployment parameters, and the hosted wallet/faucet. Publish the report and regression tests for resolved findings. No audit has been commissioned or completed. |
| Bug bounty | Define scope, severity, responsible disclosure and a funded reward budget after audit remediation. No bounty is live and no reward amount is promised. |
| Monitoring and response | Alert on provider genesis mismatch, stale indexing, abnormal pool state, failed settlements, Settings changes, faucet balance and rate-limit failures. Exercise the faucet kill switch and freeze/resume runbook; freeze must preserve repayment and eligible exits. Automated production alerting and an on-call process are not established. |
| Extended fuzzing | Increase samples and seeds beyond the 500-sample submission run; add stateful multi-transaction sequences, concurrent pool spends and adversarial multi-script compositions. Save failing seeds and minimize each regression. No extended campaign is claimed. |
| Known risks | Buyer fraud and external duplicate assignments, admin/arbiter key compromise, malicious browser code or extensions, public datum privacy, provider outages/index lag, serialized pool contention, bounded registry/position capacity, and reserve depletion remain risks. TEST_USD has no issuer backing; conversion and legal enforceability are outside the prototype. See [THREAT_MODEL.md](THREAT_MODEL.md) and [LIMITS.md](LIMITS.md). |

The operator reports using the replay supplier wallet for the hosted test faucet. Its public balance is recorded in [JUDGES.md](JUDGES.md). Dedicated faucet custody is still an operational separation task; the production mnemonic was not read or compared in this review.

## Shared receivable financing, v2

`receivable.ak` authenticates a seed-issued registry marker and buyer-scoped
invoice markers. A draw preserves all existing claims and terms, requires both
supplier and lender signatures, checks lifetime principal capacity, requires
the tagged net supplier payout and retains the exact holdback. Repayment and
reserve are backed in the one invoice output. Close pays each equal-ranking
claim from the deterministic waterfall and makes the marker state terminal.

New validator rejection cases cover unsigned parties, missing or paused Settings,
excess capacity, changed face, missing or duplicate supplier payment, redirected
marker, holdback removal, maturity bounds and registry mint authority. Generated
allocation checks cover conservation and proportional error below one raw unit.
A read-only verifier reconstructs outcomes and checks actual capital source
debits. Six scenario/lender tampering cases were rejected against the Yaci ledger.
[Evidence](evidence/v2/devnet-verification.json)

The current v2 deployment is a testnet direct-lender path with external invoice
authenticity and assignment assumptions. Registry uniqueness is scoped to one
policy. The runner controls all test keys. Expired unfunded invoices and any
pre-draw reserve can stay locked. Maximum-size 32-claim transactions have not
been proved. [Complete boundaries](spec/receivable-v2.md)

## Milestone two market pools

The new market and pool scripts authenticate each other's marker inputs and Draw redeemers. The pool independently derives the partial-advance quote from authenticated credit Settings, checks denomination, exposure and available cash, and binds the beneficiary and claim ID to its own policy. The market enforces the shared invoice capacity and preserves all prior claims. Settlement cannot redirect pooled payouts to a wallet. Collection requires terminal invoice evidence, recomputes the exact allocation and consumes the tagged receipt with the pool marker. Tests reject fabricated quotes, currency swaps, missing partner redeemers, redirected or short receipts, repeat collection and LP exits during an active loan.

One invoice output serializes its draws. A ledger race tests one winner and rejection of the rebuilt excess draw; two different invoice/pool pairs test concurrent success. These are testnet observations, without an audit or a maximum-capacity budget claim.

## Unfunded expiry recovery

The separately versioned recovery script appends Expire and preserves existing action encodings. It checks strict post-maturity validity, no claims, zero paid cash and an open invoice; it preserves the identity marker, terms and minimum ADA, and requires the exact invoice-tagged reserve payout to the configured buyer. Tests reject early expiry, redirection, underpayment, funded invoices and repeat expiry. The public receipt verifier independently checks input lineage, beneficiary, exact reserve amount, maturity and terminal backing. This does not patch deployed old scripts.

Reference scripts must be excluded from wallet seed/fee selection. The restored public market reference is held at its script address rather than a normal payment address. Its test ADA is locked. An interrupted signed attempt remains guarded until confirmation, known consumption of a required input/collateral, or a separately verified expiry. Provider absence alone does not prove non-delivery.

## Measured security evidence categories

The current suite has five properties: three v1 finance properties and two v2 allocation properties, each run with 500 samples. Totals, historical checkpoints and generated-model cases are separated in the [measured-results table](README.md#measured-tests-and-model-coverage). The v2 model covers 3,200 generated 1–32-lender portfolios and 1,001 fixed-portfolio payment amounts; compiled parity covers 229 cases.

Six selected security mutants were caught in isolated copies by the named tests in [the current report](evidence/library-extension/security-mutations.json). Baseline tests passed and deployable sources remained unchanged; compile errors do not count as a caught mutant. The harness runs in CI. This does not establish exhaustive mutation coverage or an audit.

Validator refusal tests, four tampered pool-receipt records, six direct-receipt tamper cases, the actual competing-input Preprod race, and the client's rejection of a rebuilt excess draw are different kinds of evidence. No public replay campaign of all malicious transactions is claimed. The losing over-capacity rebuild was rejected before resubmission, rather than submitted to the node as an attack.

## Versioned Settings snapshot controls

The separate `receivable_snapshot_pool` authenticates the pinned Settings NFT at draw and stores the entire applied credit parameter record in its loan. An exact continuation prevents forging that snapshot. `reject_forged_parameter_snapshot` rejects a modified cap, and `existing_snapshot_survives_collection_without_settings` proves collection uses the original claim without requiring new Settings. The real-library replay exercises upstream Settings mint/propose/apply inside application transactions; its independent verifier reads historical datums and payout/collection/redemption states. Existing market-pool deployments keep their original ABI.

The corrected local early-apply check requires validator evaluation without submission. The original Preprod early attempt was a builder interval refusal, corrected explicitly in its journal; do not count it as validator rejection. The post-activation over-cap draw is a builder refusal without submission. Receipt-tamper checks are read-only verifier rejections. Confirmed ledger outcomes are separate journal rows. No new node-submitted malicious-transaction campaign is claimed. DAO dispute source is not integrated under the cut rule; vesting is skipped. [Specification and status](spec/contracts-library-extension.md) · [Library inventory](evidence/library-extension/source-audit.json).
