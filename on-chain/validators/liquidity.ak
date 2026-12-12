use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{Script, VerificationKey, from_script}
use cardano/assets.{AssetName, PolicyId, lovelace_of, quantity_of}
use cardano/transaction.{InlineDatum, OutputReference, Transaction, find_input}
use contracts_library/settings/types.{SettingsDatum}
use credit.{authorized}
use credit_action.{
  Action, Close, Deposit, Draw, Freeze, Pay, Reserve, Resume, Withdraw,
}
use finance
use helpers
use invoice_types

pub const pool_marker = "POOL"

const max_positions = 32

pub type Position {
  key: VerificationKeyHash,
  shares: Int,
}

pub type PoolState {
  available: Int,
  shares: Int,
  positions: List<Position>,
  reserve: Int,
  loan: Option<credit.Loan>,
  frozen: Bool,
}

fn pool_assets(
  policy: PolicyId,
  currency: PolicyId,
  unit: AssetName,
  cash: Int,
  lovelace: Int,
) -> assets.Assets {
  assets.from_lovelace(lovelace)
    |> assets.add(policy, pool_marker, 1)
    |> assets.add(currency, unit, cash)
}

fn output_matches(
  tx: Transaction,
  policy: PolicyId,
  currency: PolicyId,
  unit: AssetName,
  minimum_lovelace: Int,
  state: PoolState,
) -> Bool {
  expect [out] = list.filter(
    tx.outputs,
    fn(out) { quantity_of(out.value, policy, pool_marker) == 1 },
  )
  expect InlineDatum(raw) = out.datum
  expect actual: PoolState = raw
  let ada = lovelace_of(out.value)
  out.address == from_script(policy) && out.reference_script == None && ada >= minimum_lovelace && out.value == pool_assets(
    policy,
    currency,
    unit,
    state.available + state.reserve + credit.collateral(state.loan),
    ada,
  ) && actual == state
}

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

validator liquidity(
  seed: OutputReference,
  administrator: VerificationKeyHash,
  currency: PolicyId,
  currency_name: AssetName,
  settings_policy: PolicyId,
  settings_name: AssetName,
  book: PolicyId,
  arbiter: PolicyId,
  treasury: VerificationKeyHash,
) {
  mint(_action: Data, policy: PolicyId, tx: Transaction) {
    authorized(VerificationKey(administrator), tx) && list.any(
      tx.inputs,
      fn(input) { input.output_reference == seed },
    ) && currency != policy && currency != #"" && dict.to_pairs(
      assets.tokens(tx.mint, policy),
    ) == [Pair(pool_marker, 1)] && output_matches(
      tx,
      policy,
      currency,
      currency_name,
      0,
      PoolState {
        available: 0,
        shares: 0,
        positions: [],
        reserve: 0,
        loan: None,
        frozen: False,
      },
    )
  }

  spend(
    datum: Option<PoolState>,
    action: Action,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(state) = datum
    expect Some(input) = find_input(tx.inputs, own_ref)
    expect Script(policy) = input.output.address.payment_credential
    let coin = lovelace_of(input.output.value)
    expect input.output.address == from_script(policy)
    expect
      input.output.value == pool_assets(
        policy,
        currency,
        currency_name,
        state.available + state.reserve + credit.collateral(state.loan),
        coin,
      )
    expect
      list.count(
        tx.inputs,
        fn(other) { other.output.address.payment_credential == Script(policy) },
      ) == 1
    expect dict.is_empty(assets.tokens(tx.mint, policy))
    let equity = finance.Pool {
      available: state.available,
      outstanding: 0,
      shares: state.shares,
    }
    let updated = when action is {
      Deposit { lender, amount } -> {
        expect
          !state.frozen && state.loan == None && authorized(
            VerificationKey(lender),
            tx,
          )
        let cfg = credit.read(tx, settings_policy, settings_name)
        expect !cfg.paused
        let issued = finance.deposit_shares(equity, amount)
        let positions = change_position(state.positions, lender, issued)
        expect list.length(positions) <= max_positions
        PoolState {
          ..state,
          available: state.available + amount,
          shares: state.shares + issued,
          positions,
        }
      }
      Withdraw { lender, shares } -> {
        expect state.loan == None && authorized(VerificationKey(lender), tx)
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
            currency_name,
            amount,
          )
        PoolState {
          ..state,
          available: state.available - amount,
          shares: state.shares - shares,
          positions: change_position(state.positions, lender, -shares),
        }
      }
      Reserve { amount } -> {
        expect amount > 0
        PoolState { ..state, reserve: state.reserve + amount }
      }
      Draw -> {
        expect state.loan == None && !state.frozen
        let cfg = credit.read(tx, settings_policy, settings_name)
        expect !cfg.paused
        let loan = credit.draw(tx, policy, book, state.available, cfg)
        expect
          credit.payout(
            tx.outputs,
            credit.Tag { book: policy, invoice: loan.marker, role: 0 },
            loan.terms.supplier,
            currency,
            currency_name,
            loan.quote.principal - loan.quote.recourse,
          )
        PoolState {
          ..state,
          available: state.available - loan.quote.principal,
          loan: Some(loan),
        }
      }
      Pay { amount } -> {
        expect Some(loan) = state.loan
        expect amount > 0 && loan.repaid + amount <= loan.terms.face
        PoolState {
          ..state,
          loan: Some(credit.Loan { ..loan, repaid: loan.repaid + amount }),
        }
      }
      Close -> {
        expect Some(loan) = state.loan
        expect
          loan.repaid == loan.terms.face || interval.is_entirely_after(
            tx.validity_range,
            loan.terms.due_at,
          )
        let out = finance.settle(
          loan.repaid,
          loan.quote.recourse,
          state.reserve,
          loan.quote.lender_due,
          loan.quote.fee_due,
        )
        expect
          credit.payout(
            tx.outputs,
            credit.Tag { book: policy, invoice: loan.marker, role: 1 },
            loan.terms.supplier,
            currency,
            currency_name,
            out.supplier,
          )
        expect
          credit.payout(
            tx.outputs,
            credit.Tag { book: policy, invoice: loan.marker, role: 2 },
            treasury,
            currency,
            currency_name,
            out.protocol,
          )
        let balance = state.available + out.lender
        if balance == 0 {
          PoolState {
            ..state,
            available: 0,
            reserve: out.reserve,
            loan: None,
            shares: 0,
            positions: [],
          }
        } else {
          PoolState {
            ..state,
            available: balance,
            reserve: out.reserve,
            loan: None,
          }
        }
      }
      Freeze -> {
        expect authorized(Script(arbiter), tx)
        PoolState { ..state, frozen: True }
      }
      Resume -> {
        expect authorized(VerificationKey(administrator), tx)
        PoolState { ..state, frozen: False }
      }
    }
    output_matches(tx, policy, currency, currency_name, coin, updated)
  }

  else(_) {
    fail
  }
}

const mock_policy = #"77777777777777777777777777777777777777777777777777777777"

const mock_unit = "TEST_USD"

const mock_currency =
  #"88888888888888888888888888888888888888888888888888888888"

const mock_lender = #"99999999999999999999999999999999999999999999999999999999"

fn empty() -> PoolState {
  PoolState {
    available: 0,
    shares: 0,
    positions: [],
    reserve: 0,
    loan: None,
    frozen: False,
  }
}

fn vault_output(state: PoolState) -> transaction.Output {
  transaction.Output {
    address: from_script(mock_policy),
    value: pool_assets(
      mock_policy,
      mock_currency,
      mock_unit,
      state.available + state.reserve + credit.collateral(state.loan),
      10_000_000,
    ),
    datum: InlineDatum(state),
    reference_script: None,
  }
}

fn reserve_tx() -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [
      transaction.Input {
        output_reference: helpers.mock_output_reference(0),
        output: vault_output(empty()),
      },
    ],
    outputs: [vault_output(PoolState { ..empty(), reserve: 100 })],
  }
}

fn run_action(
  state: PoolState,
  action: Action,
  ref: OutputReference,
  tx: Transaction,
) -> Bool {
  liquidity.spend(
    helpers.mock_output_reference(7),
    mock_lender,
    mock_currency,
    mock_unit,
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    helpers.test_policy_id,
    mock_policy,
    mock_lender,
    Some(state),
    action,
    ref,
    tx,
  )
}

fn check_reserve(tx: Transaction) -> Bool {
  run_action(
    empty(),
    Reserve { amount: 100 },
    helpers.mock_output_reference(0),
    tx,
  )
}

test contributed_reserve_is_backed() {
  check_reserve(reserve_tx())
}

test reject_stale_pool_reference() fail {
  run_action(
    empty(),
    Reserve { amount: 100 },
    helpers.mock_output_reference(1),
    reserve_tx(),
  )
}

test reject_unrelated_token_in_vault() fail {
  let tx = reserve_tx()
  expect [o] = tx.outputs
  check_reserve(
    Transaction {
      ..tx,
      outputs: [
        transaction.Output {
          ..o,
          value: assets.add(o.value, mock_currency, "DUST", 1),
        },
      ],
    },
  )
}

test reject_lovelace_siphon() fail {
  let tx = reserve_tx()
  expect [o] = tx.outputs
  check_reserve(
    Transaction {
      ..tx,
      outputs: [
        transaction.Output {
          ..o,
          value: assets.merge(o.value, assets.from_lovelace(-1)),
        },
      ],
    },
  )
}

test reject_datum_overstating_reserve() fail {
  let tx = reserve_tx()
  expect [o] = tx.outputs
  check_reserve(
    Transaction {
      ..tx,
      outputs: [
        transaction.Output {
          ..o,
          datum: InlineDatum(PoolState { ..empty(), reserve: 101 }),
        },
      ],
    },
  )
}

fn payment() -> transaction.Output {
  transaction.Output {
    address: address.from_verification_key(mock_lender),
    value: assets.from_asset(mock_currency, mock_unit, 100),
    datum: InlineDatum(credit.Tag { book: mock_policy, invoice: "id", role: 1 }),
    reference_script: None,
  }
}

fn check_payment(outputs: List<transaction.Output>) -> Bool {
  credit.payout(
    outputs,
    credit.Tag { book: mock_policy, invoice: "id", role: 1 },
    mock_lender,
    mock_currency,
    mock_unit,
    100,
  )
}

test unique_tag_pays_once() {
  check_payment([payment()])
}

test reject_duplicate_payment_tag() fail {
  check_payment([payment(), payment()])
}

test reject_other_invoice_tag() fail {
  let o = payment()
  check_payment(
    [
      transaction.Output {
        ..o,
        datum: InlineDatum(
          credit.Tag { book: mock_policy, invoice: "other", role: 1 },
        ),
      },
    ],
  )
}

fn default_fixture(when_due: Int) -> Bool {
  let terms = invoice_types.Terms {
    buyer: mock_lender,
    supplier: mock_lender,
    financier: mock_policy,
    payable_digest: "test",
    face: 1000,
    advance: 800,
    due_at: 100_000,
  }
  let loan = credit.Loan {
    terms,
    marker: "id",
    quote: finance.Quote {
      principal: 800,
      recourse: 80,
      lender_due: 801,
      fee_due: 8,
      rate_bps: 800,
    },
    repaid: 0,
  }
  let state = PoolState {
    ..empty(),
    loan: Some(loan),
    available: 200,
    reserve: 20,
    shares: 1000,
    positions: [Position { key: mock_lender, shares: 1000 }],
  }
  let after = PoolState { ..state, available: 300, reserve: 0, loan: None }
  let ref = helpers.mock_output_reference(0)
  let tx = Transaction {
    ..transaction.placeholder,
    inputs: [
      transaction.Input { output_reference: ref, output: vault_output(state) },
    ],
    outputs: [vault_output(after)],
    validity_range: interval.after(when_due),
  }
  run_action(state, Close, ref, tx)
}

test maturity_allows_default_close() {
  default_fixture(100_001)
}

test reject_close_before_maturity() fail {
  default_fixture(99_999)
}

fn deposit_at_capacity(lender_number: Int) -> Bool {
  let positions = list.map(
    list.range(1, 32),
    fn(n) { Position { key: bytearray.from_int_big_endian(n, 28), shares: 1 } },
  )
  let lender = bytearray.from_int_big_endian(lender_number, 28)
  let state = PoolState { ..empty(), positions, shares: 32, available: 32 }
  let after = PoolState {
    ..state,
    positions: change_position(positions, lender, 1),
    shares: 33,
    available: 33,
  }
  let current: Data = credit.Settings {
    params: credit.Parameters {
      paused: False,
      buyer: mock_lender,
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
  let settings = helpers.mock_settings_input(False)
  let config = transaction.Input {
    ..settings,
    output: transaction.Output {
      ..settings.output,
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
    },
  }
  let ref = helpers.mock_output_reference(0)
  let tx = Transaction {
    ..transaction.placeholder,
    inputs: [
      transaction.Input { output_reference: ref, output: vault_output(state) },
    ],
    reference_inputs: [config],
    extra_signatories: [lender],
    outputs: [vault_output(after)],
  }
  run_action(state, Deposit { lender, amount: 1 }, ref, tx)
}

test existing_lender_can_deposit_at_capacity() {
  deposit_at_capacity(32)
}

test reject_new_lender_at_capacity() fail {
  deposit_at_capacity(33)
}
