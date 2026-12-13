use aiken/collection/dict
use aiken/collection/list
use aiken/collection/pairs
use aiken/crypto.{VerificationKeyHash, blake2b_256}
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{Script, VerificationKey, from_script}
use cardano/assets.{AssetName, PolicyId, lovelace_of, quantity_of}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, find_input,
}
use contracts_library/settings/types.{SettingsDatum}
use credit
use finance
use helpers
use receivable_market
use receivable_pool_types.{
  Action, Collect, Deposit, Draw, Freeze, Resume, Withdraw,
}
use receivable_snapshot_types.{Loan, Position, State}
use receivable_v2

pub const marker = "POOL"

fn change_position(
  positions: List<Position>,
  key: VerificationKeyHash,
  change: Int,
) -> List<Position> {
  when positions is {
    [] -> {
      expect change > 0
      [Position { key, shares: change }]
    }
    [position, ..rest] ->
      if position.key == key {
        let next = position.shares + change
        expect next >= 0
        if next == 0 {
          rest
        } else {
          [Position { key, shares: next }, ..rest]
        }
      } else {
        [position, ..change_position(rest, key, change)]
      }
  }
}

fn value(
  policy: PolicyId,
  currency: PolicyId,
  unit: AssetName,
  cash: Int,
  ada: Int,
) -> assets.Assets {
  assets.from_lovelace(ada)
    |> assets.add(policy, marker, 1)
    |> assets.add(currency, unit, cash)
}

fn matches(
  tx: Transaction,
  policy: PolicyId,
  currency: PolicyId,
  unit: AssetName,
  ada: Int,
  state: State,
) -> Bool {
  expect [out] = list.filter(
    tx.outputs,
    fn(o) { quantity_of(o.value, policy, marker) == 1 },
  )
  expect InlineDatum(raw) = out.datum
  expect actual: State = raw
  out.address == from_script(policy) && out.reference_script == None && lovelace_of(
    out.value,
  ) >= ada && out.value == value(
    policy,
    currency,
    unit,
    state.available,
    lovelace_of(out.value),
  ) && actual == state
}

pub fn claim_id(pool: PolicyId, invoice: AssetName) -> AssetName {
  blake2b_256(bytearray.concat(pool, invoice))
}

fn invoice(
  tx: Transaction,
  book: PolicyId,
  id: AssetName,
  reference: Bool,
) -> receivable_market.State {
  let inputs = if reference {
    tx.reference_inputs
  } else {
    tx.inputs
  }
  expect [input] = list.filter(
    inputs,
    fn(i) {
      i.output.address == from_script(book) && quantity_of(
        i.output.value,
        book,
        id,
      ) == 1
    },
  )
  expect InlineDatum(raw) = input.output.datum
  expect state: receivable_market.State = raw
  state
}

fn amount_for(
  claim: receivable_v2.Claim,
  claims: List<receivable_v2.Claim>,
  paid: Int,
  reserve: Int,
) -> Int {
  let dues = list.map(claims, fn(c) { c.lender_due })
  let due = list.foldl(dues, 0, fn(n, sum) { n + sum })
  let recourse = list.foldl(claims, 0, fn(c, sum) { c.recourse + sum })
  let fees = list.foldl(claims, 0, fn(c, sum) { c.fee_due + sum })
  expect Some(index) = list.index_of(claims, claim)
  expect Some(amount) = list.at(
    receivable_v2.allocate(
      dues,
      finance.settle(paid, recourse, reserve, due, fees).lender,
    ),
    index,
  )
  amount
}

validator receivable_snapshot_pool(
  seed: OutputReference,
  administrator: VerificationKeyHash,
  currency: PolicyId,
  unit: AssetName,
  settings_policy: PolicyId,
  settings_name: AssetName,
  book: PolicyId,
  arbiter: PolicyId,
) {
  mint(_action: Data, policy: PolicyId, tx: Transaction) {
    credit.authorized(VerificationKey(administrator), tx) && currency != #"" && currency != policy && list.any(
      tx.inputs,
      fn(i) { i.output_reference == seed },
    ) && dict.to_pairs(assets.tokens(tx.mint, policy)) == [Pair(marker, 1)] && matches(
      tx,
      policy,
      currency,
      unit,
      0,
      State {
        available: 0,
        shares: 0,
        positions: [],
        loan: None,
        frozen: False,
      },
    )
  }

  spend(
    datum: Option<Data>,
    action: Action,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(raw) = datum
    expect Some(input) = find_input(tx.inputs, own_ref)
    expect Script(policy) = input.output.address.payment_credential
    expect input.output.address == from_script(policy)
    expect dict.is_empty(assets.tokens(tx.mint, policy))
    if quantity_of(input.output.value, policy, marker) == 0 {
      // A settlement receipt is spendable only alongside its authenticated pool.
      expect action == Collect
      expect tag: credit.Tag = raw
      expect [pool] = list.filter(
        tx.inputs,
        fn(i) {
          i.output.address == from_script(policy) && quantity_of(
            i.output.value,
            policy,
            marker,
          ) == 1
        },
      )
      expect InlineDatum(pool_raw) = pool.output.datum
      expect state: State = pool_raw
      expect Some(loan) = state.loan
      expect Some(redeemer) = pairs.get_first(
        tx.redeemers,
        transaction.Spend(pool.output_reference),
      )
      expect pool_action: Action = redeemer
      pool_action == Collect && tag == credit.Tag {
        book,
        invoice: loan.claim.id,
        role: 3,
      }
    } else {
      expect state: State = raw
      let ada = lovelace_of(input.output.value)
      expect
        input.output.value == value(
          policy,
          currency,
          unit,
          state.available,
          ada,
        )
      expect
        list.count(
          tx.inputs,
          fn(i) { quantity_of(i.output.value, policy, marker) == 1 },
        ) == 1
      let equity = finance.Pool {
        available: state.available,
        outstanding: 0,
        shares: state.shares,
      }
      let next = when action is {
        Deposit { lender, amount } -> {
          expect
            state.loan == None && !state.frozen && credit.authorized(
              VerificationKey(lender),
              tx,
            )
          let config = credit.read(tx, settings_policy, settings_name)
          expect !config.paused
          let issued = finance.deposit_shares(equity, amount)
          let positions = change_position(state.positions, lender, issued)
          expect list.length(positions) <= 32
          State {
            ..state,
            available: state.available + amount,
            shares: state.shares + issued,
            positions,
          }
        }
        Withdraw { lender, shares } -> {
          expect
            state.loan == None && credit.authorized(VerificationKey(lender), tx)
          let amount = finance.withdraw_value(equity, shares)
          expect
            credit.payout(
              tx.outputs,
              credit.Tag {
                book: policy,
                invoice: own_ref.transaction_id,
                role: 3 + own_ref.output_index,
              },
              lender,
              currency,
              unit,
              amount,
            )
          State {
            ..state,
            available: state.available - amount,
            shares: state.shares - shares,
            positions: change_position(state.positions, lender, -shares),
          }
        }
        Draw { invoice: id, claim } -> {
          expect state.loan == None && !state.frozen
          let config = credit.read(tx, settings_policy, settings_name)
          expect !config.paused
          expect receivable_market.Invoice { terms, paid, closed, .. } = invoice(
            tx,
            book,
            id,
            False,
          )
          expect
            !closed && paid == 0 && id == blake2b_256(
              bytearray.concat(config.buyer, terms.digest),
            )
          expect
            claim.principal > 0 && claim.principal <= state.available && claim.principal <= config.exposure_cap && claim.principal <= finance.advance(
              terms.face,
              config.advance_bps,
            )
          expect interval.Finite(start) = tx.validity_range.lower_bound.bound_type
          expect interval.Finite(end) = tx.validity_range.upper_bound.bound_type
          expect start <= end && end - start <= 120000 && end < terms.due
          let days = ( terms.due - start + 86399999 ) / 86400000
          let utilization = finance.utilization(
            state.available - claim.principal,
            claim.principal,
          )
          let quote = finance.quote(
            claim.principal,
            finance.rate(config.curve, utilization),
            days,
            config.recourse_bps,
            config.origination_bps,
            config.spread_share_bps,
          )
          expect
            claim.id == claim_id(policy, id) && claim.lender == bytearray.concat(
              #"01",
              policy,
            ) && claim.lender_due == quote.lender_due && claim.fee_due == quote.fee_due && claim.recourse == quote.recourse
          expect [partner] = list.filter(
            tx.inputs,
            fn(i) { quantity_of(i.output.value, book, id) == 1 },
          )
          expect Some(partner_raw) = pairs.get_first(
            tx.redeemers,
            transaction.Spend(partner.output_reference),
          )
          expect partner_action: receivable_market.Action = partner_raw
          expect partner_action == receivable_market.Draw { claim }
          expect [continuation] = list.filter(
            tx.outputs,
            fn(o) {
              o.address == from_script(book) && quantity_of(o.value, book, id) == 1
            },
          )
          expect
            quantity_of(continuation.value, currency, unit) == quantity_of(
              partner.output.value,
              currency,
              unit,
            ) + claim.recourse
          State {
            ..state,
            available: state.available - claim.principal,
            loan: Some(Loan { invoice: id, claim, applied_parameters: config }),
          }
        }
        Collect -> {
          expect Some(loan) = state.loan
          expect receivable_market.Invoice { claims, paid, reserve, closed, .. }
            = invoice(tx, book, loan.invoice, True)
          expect closed
          let received = amount_for(loan.claim, claims, paid, reserve)
          let tag = credit.Tag { book, invoice: loan.claim.id, role: 3 }
          let receipts = list.filter(
            tx.inputs,
            fn(i) {
              i.output.address == from_script(policy) && i.output.datum == InlineDatum(
                tag,
              )
            },
          )
          expect
            if received == 0 {
              list.is_empty(receipts)
            } else {
              expect [receipt] = receipts
              receipt.output.reference_script == None && receipt.output.value == assets.add(
                assets.from_lovelace(lovelace_of(receipt.output.value)),
                currency,
                unit,
                received,
              )
            }
          let available = state.available + received
          if available == 0 {
            State {
              available: 0,
              shares: 0,
              positions: [],
              loan: None,
              frozen: state.frozen,
            }
          } else {
            State { ..state, available, loan: None }
          }
        }
        Freeze -> {
          expect credit.authorized(Script(arbiter), tx)
          State { ..state, frozen: True }
        }
        Resume -> {
          expect credit.authorized(VerificationKey(administrator), tx)
          State { ..state, frozen: False }
        }
      }
      matches(tx, policy, currency, unit, ada, next)
    }
  }

  else(_) {
    fail
  }
}

const book = #"66666666666666666666666666666666666666666666666666666666"

const currency = #"22222222222222222222222222222222222222222222222222222222"

const supplier = #"33333333333333333333333333333333333333333333333333333333"

const lender = #"44444444444444444444444444444444444444444444444444444444"

const digest =
  #"5555555555555555555555555555555555555555555555555555555555555555"

const arbiter = #"77777777777777777777777777777777777777777777777777777777"

fn terms() -> receivable_market.Terms {
  receivable_market.Terms {
    supplier,
    digest,
    face: 1000000,
    limit: 800000,
    due: 100000,
  }
}

fn id() -> ByteArray {
  blake2b_256(bytearray.concat(helpers.test_settings_policy, digest))
}

fn claim() -> receivable_v2.Claim {
  let quote = finance.quote(500000, 575, 1, 1000, 100, 2000)
  receivable_v2.Claim {
    id: claim_id(helpers.test_policy_id, id()),
    lender: bytearray.concat(#"01", helpers.test_policy_id),
    principal: quote.principal,
    lender_due: quote.lender_due,
    fee_due: quote.fee_due,
    recourse: quote.recourse,
  }
}

fn idle() -> State {
  State {
    available: 1000000,
    shares: 1000000,
    positions: [Position { key: lender, shares: 1000000 }],
    loan: None,
    frozen: False,
  }
}

fn settings(paused: Bool) -> Input {
  let current: Data = credit.Settings {
    params: credit.Parameters {
      paused,
      buyer: helpers.test_settings_policy,
      advance_bps: 8000,
      exposure_cap: 800000,
      recourse_bps: 1000,
      origination_bps: 100,
      spread_share_bps: 2000,
      curve: finance.Curve {
        base: 200,
        slope1: 600,
        slope2: 1500,
        optimal: 8000,
      },
    },
  }
  let input = helpers.mock_settings_input(False)
  Input {
    ..input,
    output: Output {
      ..input.output,
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
    },
  }
}

fn pool_output(state: State) -> Output {
  Output {
    address: from_script(helpers.test_policy_id),
    value: assets.from_lovelace(10000000)
      |> assets.add(helpers.test_policy_id, "POOL", 1)
      |> assets.add(currency, "USD", state.available),
    datum: InlineDatum(state),
    reference_script: None,
  }
}

fn draw_tx(c: receivable_v2.Claim) -> Transaction {
  let before = idle()
  let after = State {
    ..before,
    available: before.available - c.principal,
    loan: Some(
      Loan { invoice: id(), claim: c, applied_parameters: test_snapshot() },
    ),
  }
  let old = receivable_market.Invoice {
    terms: terms(),
    claims: [],
    paid: 0,
    reserve: 0,
    closed: False,
  }
  let next = receivable_market.Invoice {
    terms: terms(),
    claims: [c],
    paid: 0,
    reserve: 0,
    closed: False,
  }
  let accepted = Output {
    address: from_script(book),
    value: assets.from_lovelace(12000000) |> assets.add(book, id(), 1),
    datum: InlineDatum(old),
    reference_script: None,
  }
  let pool_action: Data = Draw { invoice: id(), claim: c }
  let invoice_action: Data = receivable_market.Draw { claim: c }
  Transaction {
    ..transaction.placeholder,
    inputs: [
      Input {
        output_reference: helpers.mock_output_reference(0),
        output: pool_output(before),
      },
      Input {
        output_reference: helpers.mock_output_reference(1),
        output: accepted,
      },
    ],
    outputs: [
      pool_output(after),
      Output {
        ..accepted,
        value: accepted.value |> assets.add(currency, "USD", c.recourse),
        datum: InlineDatum(next),
      },
    ],
    reference_inputs: [settings(False)],
    redeemers: [
      Pair(transaction.Spend(helpers.mock_output_reference(0)), pool_action),
      Pair(transaction.Spend(helpers.mock_output_reference(1)), invoice_action),
    ],
    extra_signatories: [supplier],
    validity_range: interval.between(0, 30000),
  }
}

fn check(state: State, action: Action, tx: Transaction) -> Bool {
  let raw: Data = state
  receivable_snapshot_pool.spend(
    helpers.mock_output_reference(8),
    lender,
    currency,
    "USD",
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    book,
    arbiter,
    Some(raw),
    action,
    helpers.mock_output_reference(0),
    tx,
  )
}

test pool_draw_quotes_and_authenticates_invoice() {
  let c = claim()
  check(idle(), Draw { invoice: id(), claim: c }, draw_tx(c))
}

test reject_fabricated_quote() fail {
  let c = receivable_v2.Claim { ..claim(), lender_due: 600000 }
  check(idle(), Draw { invoice: id(), claim: c }, draw_tx(c))
}

test reject_wrong_pool_beneficiary() fail {
  let c = receivable_v2.Claim {
    ..claim(),
    lender: bytearray.concat(#"01", book),
  }
  check(idle(), Draw { invoice: id(), claim: c }, draw_tx(c))
}

test reject_unrelated_claim_id() fail {
  let c = receivable_v2.Claim { ..claim(), id: digest }
  check(idle(), Draw { invoice: id(), claim: c }, draw_tx(c))
}

test reject_paused_pool_draw() fail {
  let c = claim()
  check(
    idle(),
    Draw { invoice: id(), claim: c },
    Transaction { ..draw_tx(c), reference_inputs: [settings(True)] },
  )
}

test reject_missing_partner_redeemer() fail {
  let c = claim()
  check(
    idle(),
    Draw { invoice: id(), claim: c },
    Transaction { ..draw_tx(c), redeemers: [] },
  )
}

test reject_currency_swap() fail {
  let c = claim()
  let tx = draw_tx(c)
  expect [pool, invoice] = tx.outputs
  check(
    idle(),
    Draw { invoice: id(), claim: c },
    Transaction {
      ..tx,
      outputs: [
        pool,
        Output {
          ..invoice,
          value: invoice.value |> assets.add(currency, "USD", -c.recourse),
        },
      ],
    },
  )
}

fn collect_tx() -> Transaction {
  let c = claim()
  let before = State {
    ..idle(),
    available: 500000,
    loan: Some(
      Loan { invoice: id(), claim: c, applied_parameters: test_snapshot() },
    ),
  }
  let after = State { ..idle(), available: 500000 + c.lender_due }
  let terminal = Output {
    address: from_script(book),
    value: assets.from_lovelace(12000000) |> assets.add(book, id(), 1),
    datum: InlineDatum(
      receivable_market.Invoice {
        terms: terms(),
        claims: [c],
        paid: 1000000,
        reserve: 0,
        closed: True,
      },
    ),
    reference_script: None,
  }
  let receipt = Output {
    address: from_script(helpers.test_policy_id),
    value: assets.from_lovelace(2000000)
      |> assets.add(currency, "USD", c.lender_due),
    datum: InlineDatum(credit.Tag { book, invoice: c.id, role: 3 }),
    reference_script: None,
  }
  let action: Data = Collect
  Transaction {
    ..transaction.placeholder,
    inputs: [
      Input {
        output_reference: helpers.mock_output_reference(0),
        output: pool_output(before),
      },
      Input {
        output_reference: helpers.mock_output_reference(1),
        output: receipt,
      },
    ],
    outputs: [pool_output(after)],
    reference_inputs: [
      Input {
        output_reference: helpers.mock_output_reference(2),
        output: terminal,
      },
    ],
    redeemers: [
      Pair(transaction.Spend(helpers.mock_output_reference(0)), action),
      Pair(transaction.Spend(helpers.mock_output_reference(1)), action),
    ],
  }
}

fn loan_state() -> State {
  State {
    ..idle(),
    available: 500000,
    loan: Some(
      Loan {
        invoice: id(),
        claim: claim(),
        applied_parameters: test_snapshot(),
      },
    ),
  }
}

test collect_exact_terminal_allocation() {
  check(loan_state(), Collect, collect_tx())
}

test receipt_requires_matching_pool_collection() {
  let raw: Data = credit.Tag { book, invoice: claim().id, role: 3 }
  receivable_snapshot_pool.spend(
    helpers.mock_output_reference(8),
    lender,
    currency,
    "USD",
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    book,
    arbiter,
    Some(raw),
    Collect,
    helpers.mock_output_reference(1),
    collect_tx(),
  )
}

test reject_collection_without_terminal_invoice() fail {
  check(
    loan_state(),
    Collect,
    Transaction { ..collect_tx(), reference_inputs: [] },
  )
}

test reject_overstated_collection() fail {
  let tx = collect_tx()
  let after = State { ..idle(), available: 500001 + claim().lender_due }
  expect
    check(
      loan_state(),
      Collect,
      Transaction { ..tx, outputs: [pool_output(after)] },
    )
  True
}

test reject_short_settlement_receipt() fail {
  let tx = collect_tx()
  expect [pool, receipt] = tx.inputs
  check(
    loan_state(),
    Collect,
    Transaction {
      ..tx,
      inputs: [
        pool,
        Input {
          ..receipt,
          output: Output {
            ..receipt.output,
            value: receipt.output.value |> assets.add(currency, "USD", -1),
          },
        },
      ],
    },
  )
}

test reject_deposit_during_active_loan() fail {
  check(loan_state(), Deposit { lender, amount: 1 }, collect_tx())
}

test reject_redemption_during_active_loan() fail {
  check(loan_state(), Withdraw { lender, shares: 1 }, collect_tx())
}

test reject_receipt_without_its_pool_marker() fail {
  let tx = collect_tx()
  let raw: Data = credit.Tag { book, invoice: claim().id, role: 3 }
  receivable_snapshot_pool.spend(
    helpers.mock_output_reference(8),
    lender,
    currency,
    "USD",
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    book,
    arbiter,
    Some(raw),
    Collect,
    helpers.mock_output_reference(1),
    Transaction { ..tx, inputs: list.drop(tx.inputs, 1) },
  )
}

test reject_collection_after_loan_cleared() fail {
  let tx = collect_tx()
  expect [pool, receipt] = tx.inputs
  check(
    idle(),
    Collect,
    Transaction {
      ..tx,
      inputs: [Input { ..pool, output: pool_output(idle()) }, receipt],
    },
  )
}

test zero_allocation_closes_without_receipt() {
  let small = receivable_v2.Claim {
    ..claim(),
    principal: 2,
    lender_due: 2,
    fee_due: 0,
    recourse: 1,
  }
  let other = receivable_v2.Claim {
    ..claim(),
    id: digest,
    lender: bytearray.concat(#"01", book),
  }
  let before = State {
    ..idle(),
    available: 999998,
    loan: Some(
      Loan { invoice: id(), claim: small, applied_parameters: test_snapshot() },
    ),
  }
  let after = State { ..idle(), available: 999998 }
  let terminal = Output {
    address: from_script(book),
    value: assets.from_lovelace(12000000) |> assets.add(book, id(), 1),
    datum: InlineDatum(
      receivable_market.Invoice {
        terms: terms(),
        claims: [small, other],
        paid: 0,
        reserve: 0,
        closed: True,
      },
    ),
    reference_script: None,
  }
  let tx = Transaction {
    ..transaction.placeholder,
    inputs: [
      Input {
        output_reference: helpers.mock_output_reference(0),
        output: pool_output(before),
      },
    ],
    outputs: [pool_output(after)],
    reference_inputs: [
      Input {
        output_reference: helpers.mock_output_reference(2),
        output: terminal,
      },
    ],
  }
  check(before, Collect, tx)
}

fn maintenance_tx(frozen: Bool) -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [
      Input {
        output_reference: helpers.mock_output_reference(0),
        output: pool_output(idle()),
      },
    ],
    outputs: [pool_output(State { ..idle(), frozen })],
  }
}

test freeze_requires_registered_script_authorization() {
  let tx = maintenance_tx(True)
  check(
    idle(),
    Freeze,
    Transaction { ..tx, withdrawals: [Pair(Script(arbiter), 0)] },
  )
}

test reject_admin_signature_instead_of_freeze_authority() fail {
  let tx = maintenance_tx(True)
  check(idle(), Freeze, Transaction { ..tx, extra_signatories: [lender] })
}

test administrator_can_resume_pool() {
  let before = State { ..idle(), frozen: True }
  let tx = maintenance_tx(False)
  check(
    before,
    Resume,
    Transaction {
      ..tx,
      inputs: [
        Input {
          output_reference: helpers.mock_output_reference(0),
          output: pool_output(before),
        },
      ],
      extra_signatories: [lender],
    },
  )
}

test reject_unauthorized_resume() fail {
  check(idle(), Resume, maintenance_tx(False))
}

fn test_snapshot() -> credit.Parameters {
  credit.read(
    Transaction {
      ..transaction.placeholder,
      reference_inputs: [settings(False)],
    },
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
  )
}

test reject_forged_parameter_snapshot() fail {
  let c = claim()
  let tx = draw_tx(c)
  expect [pool, invoice] = tx.outputs
  let altered = State {
    ..idle(),
    available: 500000,
    loan: Some(
      Loan {
        invoice: id(),
        claim: c,
        applied_parameters: credit.Parameters {
          ..test_snapshot(),
          exposure_cap: 999999,
        },
      },
    ),
  }
  expect
    check(
      idle(),
      Draw { invoice: id(), claim: c },
      Transaction {
        ..tx,
        outputs: [Output { ..pool, datum: InlineDatum(altered) }, invoice],
      },
    )
  True
}

test existing_snapshot_survives_collection_without_settings() {
  let tx = collect_tx()
  // Collection only reads the terminal invoice, not the current credit Settings.
  check(loan_state(), Collect, tx)
}
