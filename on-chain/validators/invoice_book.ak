use aiken/collection/dict
use aiken/collection/list
use aiken/collection/pairs
use aiken/crypto.{VerificationKeyHash, blake2b_256}
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{Script, VerificationKey, from_script}
use cardano/assets.{AssetName, PolicyId, has_nft_strict, lovelace_of}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, find_input,
}
use credit_action
use helpers
use invoice_types.{Accepted, Funded, Registry, State, Terms}
use protocol_settings

const registry_token: AssetName = #""

const registry_limit = 64

pub type MintAction {
  Initialize
  Issue
}

pub type SpendAction {
  Accept { terms: Terms }
  Fund
  FundFromPool
}

pub fn marker(terms: Terms) -> AssetName {
  blake2b_256(bytearray.concat(terms.buyer, terms.payable_digest))
}

fn single_mint(tx: Transaction, policy: PolicyId, name: AssetName) -> Bool {
  dict.to_pairs(assets.tokens(tx.mint, policy)) == [Pair(name, 1)]
}

fn state_output(
  outputs: List<Output>,
  policy: PolicyId,
  name: AssetName,
  minimum_lovelace: Int,
  expected: State,
) -> Bool {
  expect [continuation] = list.filter(
    outputs,
    fn(output) { has_nft_strict(output.value, policy, name) },
  )
  expect InlineDatum(raw) = continuation.datum
  expect observed: State = raw
  continuation.address == from_script(policy) && continuation.reference_script == None && lovelace_of(
    continuation.value,
  ) >= minimum_lovelace && observed == expected
}

fn single_book_input(inputs: List<Input>, policy: PolicyId) -> Bool {
  list.count(
    inputs,
    fn(input) { input.output.address.payment_credential == Script(policy) },
  ) == 1
}

fn valid_terms(
  terms: Terms,
  buyer: VerificationKeyHash,
  tx: Transaction,
) -> Bool {
  terms.buyer == buyer && list.has(tx.extra_signatories, buyer) && bytearray.length(
    terms.payable_digest,
  ) == 32 && bytearray.length(terms.supplier) == 28 && bytearray.length(
    terms.financier,
  ) == 28 && terms.supplier != terms.financier && terms.advance > 0 && terms.face >= terms.advance && interval.is_entirely_before(
    tx.validity_range,
    terms.due_at,
  )
}

fn net_lovelace(tx: Transaction, key: VerificationKeyHash) -> Int {
  let received = list.foldl(
    tx.outputs,
    0,
    fn(output, sum) {
      if output.address.payment_credential == VerificationKey(key) {
        sum + lovelace_of(output.value)
      } else {
        sum
      }
    },
  )
  let spent = list.foldl(
    tx.inputs,
    0,
    fn(input, sum) {
      if input.output.address.payment_credential == VerificationKey(key) {
        sum + lovelace_of(input.output.value)
      } else {
        sum
      }
    },
  )
  received - spent
}

validator invoice_book(
  seed: OutputReference,
  admin: VerificationKeyHash,
  buyer: VerificationKeyHash,
  settings_policy: PolicyId,
  settings_name: AssetName,
) {
  mint(action: MintAction, policy: PolicyId, tx: Transaction) {
    when action is {
      Initialize ->
        list.has(tx.extra_signatories, admin) && list.any(
          tx.inputs,
          fn(input) { input.output_reference == seed },
        ) && single_mint(tx, policy, registry_token) && state_output(
          tx.outputs,
          policy,
          registry_token,
          0,
          Registry { used: [] },
        )
      Issue -> {
        expect [Pair(name, 1)] = dict.to_pairs(assets.tokens(tx.mint, policy))
        bytearray.length(name) == 32 && list.any(
          tx.inputs,
          fn(input) {
            input.output.address == from_script(policy) && has_nft_strict(
              input.output.value,
              policy,
              registry_token,
            )
          },
        )
      }
    }
  }

  spend(
    datum: Option<State>,
    action: SpendAction,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(input) = find_input(tx.inputs, own_ref)
    expect Script(policy) = input.output.address.payment_credential
    expect Some(state) = datum
    expect input.output.address == from_script(policy)
    expect single_book_input(tx.inputs, policy)
    let minimum = lovelace_of(input.output.value)
    let config = protocol_settings.read(tx, settings_policy, settings_name)
    expect !config.pause_protocol

    when (state, action) is {
      (Registry { used }, Accept { terms }) -> {
        let id = marker(terms)
        has_nft_strict(input.output.value, policy, registry_token) && list.length(
          used,
        ) < registry_limit && !list.has(used, id) && valid_terms(
          terms,
          buyer,
          tx,
        ) && single_mint(tx, policy, id) && state_output(
          tx.outputs,
          policy,
          registry_token,
          minimum,
          Registry { used: [id, ..used] },
        ) && state_output(tx.outputs, policy, id, 0, Accepted { terms })
      }
      (Accepted { terms }, Fund) -> {
        let id = marker(terms)
        has_nft_strict(input.output.value, policy, id) && dict.is_empty(
          assets.tokens(tx.mint, policy),
        ) && list.has(tx.extra_signatories, terms.financier) && interval.is_entirely_before(
          tx.validity_range,
          terms.due_at,
        ) && net_lovelace(tx, terms.supplier) >= terms.advance && state_output(
          tx.outputs,
          policy,
          id,
          minimum,
          Funded { terms },
        )
      }
      (Accepted { terms }, FundFromPool) -> {
        let id = marker(terms)
        expect [vault] = list.filter(
          tx.inputs,
          fn(i) {
            i.output.address == from_script(terms.financier) && assets.quantity_of(
              i.output.value,
              terms.financier,
              "POOL",
            ) == 1
          },
        )
        expect Some(raw_action) = pairs.get_first(
          tx.redeemers,
          transaction.Spend(vault.output_reference),
        )
        expect pool_action: credit_action.Action = raw_action
        pool_action == credit_action.Draw && has_nft_strict(
          input.output.value,
          policy,
          id,
        ) && vault.output_reference != own_ref && dict.is_empty(
          assets.tokens(tx.mint, policy),
        ) && interval.is_entirely_before(tx.validity_range, terms.due_at) && state_output(
          tx.outputs,
          policy,
          id,
          minimum,
          Funded { terms },
        )
      }
      _ -> False
    }
  }

  else(_) {
    fail
  }
}

// Test fixtures use the generated project's authentic Settings datum shape.
const test_book = #"01010101010101010101010101010101010101010101010101010101"

const test_buyer = #"02020202020202020202020202020202020202020202020202020202"

const test_supplier =
  #"03030303030303030303030303030303030303030303030303030303"

const test_financier =
  #"04040404040404040404040404040404040404040404040404040404"

const test_admin = #"05050505050505050505050505050505050505050505050505050505"

const test_digest =
  #"0606060606060606060606060606060606060606060606060606060606060606"

fn test_terms() -> Terms {
  Terms {
    buyer: test_buyer,
    supplier: test_supplier,
    financier: test_financier,
    payable_digest: test_digest,
    face: 10_000_000,
    advance: 8_000_000,
    due_at: 100_000,
  }
}

fn test_output(name: AssetName, datum: State) -> Output {
  Output {
    address: from_script(test_book),
    value: assets.add(assets.from_lovelace(3_000_000), test_book, name, 1),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

fn input_with(name: AssetName, datum: State) -> Input {
  Input {
    output_reference: helpers.mock_output_reference(0),
    output: test_output(name, datum),
  }
}

fn registration(used: List<AssetName>) -> Transaction {
  let terms = test_terms()
  let id = marker(terms)
  Transaction {
    ..transaction.placeholder,
    inputs: [input_with(registry_token, Registry { used })],
    outputs: [
      test_output(registry_token, Registry { used: [id, ..used] }),
      test_output(id, Accepted { terms }),
    ],
    extra_signatories: [test_buyer],
    validity_range: interval.between(1, 50_000),
    mint: assets.from_asset(test_book, id, 1),
  }
    |> helpers.with_settings(False)
}

fn spend_fixture(state: State, action: SpendAction, tx: Transaction) -> Bool {
  invoice_book.spend(
    helpers.mock_output_reference(1),
    test_admin,
    test_buyer,
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    Some(state),
    action,
    helpers.mock_output_reference(0),
    tx,
  )
}

fn mint_fixture(action: MintAction, tx: Transaction) -> Bool {
  invoice_book.mint(
    helpers.mock_output_reference(1),
    test_admin,
    test_buyer,
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    action,
    test_book,
    tx,
  )
}

test initialize_registry() {
  let tx = Transaction {
    ..transaction.placeholder,
    inputs: [helpers.mock_input(helpers.mock_output_reference(1))],
    outputs: [test_output(registry_token, Registry { used: [] })],
    extra_signatories: [test_admin],
    mint: assets.from_asset(test_book, registry_token, 1),
  }
  mint_fixture(Initialize, tx)
}

test accept_signed_payable() {
  let tx = registration([])
  mint_fixture(Issue, tx) && spend_fixture(
    Registry { used: [] },
    Accept { terms: test_terms() },
    tx,
  )
}

test reject_duplicate_payable() fail {
  let used = [marker(test_terms())]
  spend_fixture(
    Registry { used },
    Accept { terms: test_terms() },
    registration(used),
  )
}

test reject_unsigned_payable() fail {
  let tx = Transaction { ..registration([]), extra_signatories: [] }
  spend_fixture(Registry { used: [] }, Accept { terms: test_terms() }, tx)
}

test reject_unbacked_marker() fail {
  mint_fixture(Issue, Transaction { ..registration([]), inputs: [] })
}

test reject_marker_over_mint() fail {
  let mx = assets.from_asset(test_book, marker(test_terms()), 2)
  mint_fixture(Issue, Transaction { ..registration([]), mint: mx })
}

fn funding() -> Transaction {
  let terms = test_terms()
  let supplier_output = Output {
    address: address.from_verification_key(test_supplier),
    value: assets.from_lovelace(terms.advance),
    datum: transaction.NoDatum,
    reference_script: None,
  }
  Transaction {
    ..transaction.placeholder,
    inputs: [input_with(marker(terms), Accepted { terms })],
    outputs: [test_output(marker(terms), Funded { terms }), supplier_output],
    validity_range: interval.between(1, 50_000),
    extra_signatories: [test_financier],
  }
    |> helpers.with_settings(False)
}

test first_advance_pays_supplier() {
  spend_fixture(Accepted { terms: test_terms() }, Fund, funding())
}

test funded_invoice_cannot_be_funded_twice() fail {
  spend_fixture(Funded { terms: test_terms() }, Fund, funding())
}

test reject_advance_without_supplier_payment() fail {
  let terms = test_terms()
  let tx = Transaction {
    ..funding(),
    outputs: [test_output(marker(terms), Funded { terms })],
  }
  spend_fixture(Accepted { terms }, Fund, tx)
}

test reject_time_range_crossing_due_date() fail {
  let tx = Transaction {
    ..funding(),
    validity_range: interval.between(1, 100_001),
  }
  spend_fixture(Accepted { terms: test_terms() }, Fund, tx)
}

test reject_funding_when_settings_paused() fail {
  spend_fixture(
    Accepted { terms: test_terms() },
    Fund,
    helpers.with_settings(funding(), True),
  )
}

test reject_funding_without_financier_signature() fail {
  let tx = Transaction { ..funding(), extra_signatories: [test_buyer] }
  spend_fixture(Accepted { terms: test_terms() }, Fund, tx)
}

test reject_marker_burn() fail {
  let tx = registration([])
  mint_fixture(
    Issue,
    Transaction {
      ..tx,
      mint: assets.from_asset(test_book, marker(test_terms()), -1),
    },
  )
}

test reject_changed_funded_face() fail {
  let t = test_terms()
  let id = marker(t)
  let tx = funding()
  expect [_, payment] = tx.outputs
  let changed = Terms { ..t, face: t.face + 1 }
  spend_fixture(
    Accepted { terms: t },
    Fund,
    Transaction {
      ..tx,
      outputs: [test_output(id, Funded { terms: changed }), payment],
    },
  )
}

test reject_registration_at_capacity() fail {
  let used = list.repeat(#"01", 64)
  spend_fixture(
    Registry { used },
    Accept { terms: test_terms() },
    registration(used),
  )
}

test reject_pool_action_substitution() fail {
  check_partner(credit_action.Close)
}

test matching_partner_draw() {
  check_partner(credit_action.Draw)
}

fn check_partner(action: credit_action.Action) -> Bool {
  let terms = test_terms()
  let base = funding()
  let vault_ref = helpers.mock_output_reference(7)
  let vault = Input {
    output_reference: vault_ref,
    output: Output {
      address: from_script(test_financier),
      value: assets.from_asset(test_financier, "POOL", 1),
      datum: transaction.NoDatum,
      reference_script: None,
    },
  }
  let action_data: Data = action
  let tx = Transaction {
    ..base,
    inputs: [vault, ..base.inputs],
    redeemers: [Pair(transaction.Spend(vault_ref), action_data)],
  }
  spend_fixture(Accepted { terms }, FundFromPool, tx)
}
