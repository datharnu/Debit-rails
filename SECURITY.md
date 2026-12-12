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
