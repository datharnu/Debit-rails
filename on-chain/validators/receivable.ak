use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash, blake2b_256}
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{from_script}
use cardano/assets.{AssetName, PolicyId, has_nft_strict, lovelace_of}
use cardano/transaction.{InlineDatum, OutputReference, Transaction, find_input}
use credit
use finance
use helpers
use protocol_settings
use receivable_v2.{Capacity, Claim}

pub type Terms {
  supplier: VerificationKeyHash,
  digest: ByteArray,
  face: Int,
  limit: Int,
  due: Int,
}

pub type State {
  Registry { used: List<AssetName> }
  Invoice {
    terms: Terms,
    claims: List<Claim>,
    paid: Int,
    reserve: Int,
    closed: Bool,
  }
}

pub type Action {
  Accept { terms: Terms }
  Draw { claim: Claim }
  Pay { amount: Int }
  Reserve { amount: Int }
  Close
}

fn total_recourse(claims: List<Claim>) -> Int {
  list.foldl(claims, 0, fn(c, sum) { sum + c.recourse })
}

fn backing(state: State) -> Int {
  when state is {
    Invoice { claims, paid, reserve, closed, .. } ->
      if closed {
        0
      } else {
        paid + reserve + total_recourse(claims)
      }
    Registry { .. } -> 0
  }
}

fn terms_valid(terms: Terms, tx: Transaction) -> Bool {
  bytearray.length(terms.supplier) == 28 && bytearray.length(terms.digest) == 32 && terms.face > 0 && terms.limit > 0 && terms.limit <= terms.face && interval.is_entirely_before(
    tx.validity_range,
    terms.due,
  )
}

fn unique_mint(tx: Transaction, policy: PolicyId, name: AssetName) -> Bool {
  dict.to_pairs(assets.tokens(tx.mint, policy)) == [Pair(name, 1)]
}

fn matches(
  tx: Transaction,
  policy: PolicyId,
  name: AssetName,
  currency: PolicyId,
  unit: AssetName,
  minimum_ada: Int,
  expected: State,
) -> Bool {
  expect [out] = list.filter(
    tx.outputs,
    fn(o) { assets.quantity_of(o.value, policy, name) == 1 },
  )
  expect InlineDatum(raw) = out.datum
  expect actual: State = raw
  let ada = lovelace_of(out.value)
  let expected_value = assets.from_lovelace(ada)
    |> assets.add(policy, name, 1)
    |> assets.add(currency, unit, backing(expected))
  actual == expected && out.address == from_script(policy) && out.reference_script == None && ada >= minimum_ada && out.value == expected_value
}

validator receivable(
  seed: OutputReference,
  buyer: VerificationKeyHash,
  currency: PolicyId,
  unit: AssetName,
  treasury: VerificationKeyHash,
  settings_policy: PolicyId,
  settings_name: AssetName,
) {
  mint(_action: Data, policy: PolicyId, tx: Transaction) {
    expect currency != #"" && currency != policy
    expect
      bytearray.length(currency) == 28 && bytearray.length(buyer) == 28 && bytearray.length(
        treasury,
      ) == 28
    expect list.has(tx.extra_signatories, buyer)
    if list.any(tx.inputs, fn(i) { i.output_reference == seed }) {
      unique_mint(tx, policy, #"") && matches(
        tx,
        policy,
        #"",
        currency,
        unit,
        0,
        Registry { used: [] },
      )
    } else {
      expect [input] = list.filter(
        tx.inputs,
        fn(i) {
          i.output.address == from_script(policy) && has_nft_strict(
            i.output.value,
            policy,
            #"",
          )
        },
      )
      expect InlineDatum(raw) = input.output.datum
      expect Registry { used }: State = raw
      expect [Pair(name, 1)] = dict.to_pairs(assets.tokens(tx.mint, policy))
      name != #"" && !list.has(used, name)
    }
  }

  spend(
    datum: Option<State>,
    action: Action,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(state) = datum
    expect Some(input) = find_input(tx.inputs, own_ref)
    expect
      input.output.address == from_script(
        own_policy(input.output.value, currency),
      )
    let policy = own_policy(input.output.value, currency)
    let ada = lovelace_of(input.output.value)
    expect [Pair(name, 1)] = dict.to_pairs(
      assets.tokens(input.output.value, policy),
    )
    let expected_value = assets.from_lovelace(ada)
      |> assets.add(policy, name, 1)
      |> assets.add(currency, unit, backing(state))
    expect input.output.value == expected_value
    expect
      list.count(tx.inputs, fn(i) { i.output.address == from_script(policy) }) == 1
    when (state, action) is {
      (Registry { used }, Accept { terms }) -> {
        let id = blake2b_256(bytearray.concat(buyer, terms.digest))
        let config = protocol_settings.read(tx, settings_policy, settings_name)
        !config.pause_protocol && list.has(tx.extra_signatories, buyer) && terms_valid(
          terms,
          tx,
        ) && list.length(used) < 64 && !list.has(used, id) && name == #"" && unique_mint(
          tx,
          policy,
          id,
        ) && matches(
          tx,
          policy,
          #"",
          currency,
          unit,
          ada,
          Registry { used: [id, ..used] },
        ) && matches(
          tx,
          policy,
          id,
          currency,
          unit,
          0,
          Invoice { terms, claims: [], paid: 0, reserve: 0, closed: False },
        )
      }
      (Invoice { terms, claims, paid, reserve, closed }, _) -> {
        expect
          !closed && name == blake2b_256(bytearray.concat(buyer, terms.digest))
        expect dict.is_empty(assets.tokens(tx.mint, policy))
        let next = when action is {
          Draw { claim } -> {
            let config = protocol_settings.read(
              tx,
              settings_policy,
              settings_name,
            )
            expect !config.pause_protocol && paid == 0 && terms_valid(terms, tx)
            expect
              list.has(tx.extra_signatories, terms.supplier) && list.has(
                tx.extra_signatories,
                claim.lender,
              )
            expect
              bytearray.length(claim.lender) == 28 && bytearray.length(claim.id) == 32
            expect
              claim.recourse >= finance.recourse(claim.principal, 1000) && claim.recourse <= finance.recourse(
                claim.principal,
                2000,
              )
            let capacity = receivable_v2.add_claim(
              Capacity { face: terms.face, limit: terms.limit, claims },
              claim,
            )
            expect
              credit.payout(
                tx.outputs,
                credit.Tag { book: policy, invoice: claim.id, role: 0 },
                terms.supplier,
                currency,
                unit,
                claim.principal - claim.recourse,
              )
            Invoice {
              terms,
              claims: capacity.claims,
              paid,
              reserve,
              closed: False,
            }
          }
          Pay { amount } -> {
            expect
              !list.is_empty(claims) && amount > 0 && paid + amount <= terms.face
            Invoice {
              terms,
              claims,
              paid: paid + amount,
              reserve,
              closed: False,
            }
          }
          Reserve { amount } -> {
            expect amount > 0
            Invoice {
              terms,
              claims,
              paid,
              reserve: reserve + amount,
              closed: False,
            }
          }
          Close -> {
            expect
              !list.is_empty(claims) && (
                paid == terms.face || interval.is_entirely_after(
                  tx.validity_range,
                  terms.due,
                )
              )
            let dues = list.map(claims, fn(c) { c.lender_due })
            let total = list.foldl(dues, 0, fn(due, sum) { sum + due })
            let fees = list.foldl(claims, 0, fn(c, sum) { sum + c.fee_due })
            let result = finance.settle(
              paid,
              total_recourse(claims),
              reserve,
              total,
              fees,
            )
            expect
              pay_claims(
                tx,
                claims,
                receivable_v2.allocate(dues, result.lender),
                policy,
                currency,
                unit,
              )
            expect
              credit.payout(
                tx.outputs,
                credit.Tag { book: policy, invoice: name, role: 1 },
                terms.supplier,
                currency,
                unit,
                result.supplier,
              )
            expect
              credit.payout(
                tx.outputs,
                credit.Tag { book: policy, invoice: name, role: 2 },
                treasury,
                currency,
                unit,
                result.protocol,
              )
            // The prefunded reserve sponsor is the buyer. Unused reserve is returned at close.
            expect
              credit.payout(
                tx.outputs,
                credit.Tag { book: policy, invoice: name, role: 4 },
                buyer,
                currency,
                unit,
                result.reserve,
              )
            Invoice { terms, claims, paid, reserve, closed: True }
          }
          _ -> fail
        }
        matches(tx, policy, name, currency, unit, ada, next)
      }
      _ -> False
    }
  }

  else(_) {
    fail
  }
}

fn own_policy(value: assets.Assets, currency: PolicyId) -> PolicyId {
  // Currency is excluded and ADA has no token policy. Exactly one marker policy remains.
  expect [policy] = list.filter(
    assets.policies(value),
    fn(p) { p != currency && p != #"" },
  )
  policy
}

fn pay_claims(
  tx: Transaction,
  claims: List<Claim>,
  amounts: List<Int>,
  policy: PolicyId,
  currency: PolicyId,
  unit: AssetName,
) -> Bool {
  when (claims, amounts) is {
    ([], []) -> True
    ([claim, ..rest], [amount, ..remaining]) ->
      credit.payout(
        tx.outputs,
        credit.Tag { book: policy, invoice: claim.id, role: 3 },
        claim.lender,
        currency,
        unit,
        amount,
      ) && pay_claims(tx, rest, remaining, policy, currency, unit)
    _ -> False
  }
}

const test_currency =
  #"22222222222222222222222222222222222222222222222222222222"

const supplier_key = #"33333333333333333333333333333333333333333333333333333333"

const lender_key = #"44444444444444444444444444444444444444444444444444444444"

const digest =
  #"5555555555555555555555555555555555555555555555555555555555555555"

fn test_terms() -> Terms {
  Terms { supplier: supplier_key, digest, face: 1000, limit: 800, due: 100000 }
}

fn test_claim() -> Claim {
  Claim {
    id: digest,
    lender: lender_key,
    principal: 500,
    lender_due: 510,
    fee_due: 5,
    recourse: 50,
  }
}

fn fixture(claim: Claim, signers: List<VerificationKeyHash>) -> Transaction {
  let policy = helpers.test_policy_id
  let terms = test_terms()
  let name = blake2b_256(bytearray.concat(helpers.test_settings_policy, digest))
  let old = Invoice { terms, claims: [], paid: 0, reserve: 0, closed: False }
  let next = Invoice {
    terms,
    claims: [claim],
    paid: 0,
    reserve: 0,
    closed: False,
  }
  let input = transaction.Input {
    output_reference: helpers.mock_output_reference(0),
    output: transaction.Output {
      address: from_script(policy),
      value: assets.from_lovelace(3000000) |> assets.add(policy, name, 1),
      datum: InlineDatum(old),
      reference_script: None,
    },
  }
  let continuation = transaction.Output {
    ..input.output,
    value: input.output.value
      |> assets.add(test_currency, "USD", claim.recourse),
    datum: InlineDatum(next),
  }
  let payout = transaction.Output {
    address: address.from_verification_key(supplier_key),
    value: assets.from_lovelace(2000000)
      |> assets.add(test_currency, "USD", claim.principal - claim.recourse),
    datum: InlineDatum(credit.Tag { book: policy, invoice: claim.id, role: 0 }),
    reference_script: None,
  }
  helpers.with_settings(
    Transaction {
      ..transaction.placeholder,
      inputs: [input],
      outputs: [continuation, payout],
      extra_signatories: signers,
      validity_range: interval.between(0, 30000),
    },
    False,
  )
}

fn check_draw(claim: Claim, tx: Transaction) -> Bool {
  let terms = test_terms()
  receivable.spend(
    helpers.mock_output_reference(8),
    helpers.test_settings_policy,
    test_currency,
    "USD",
    helpers.test_settings_policy,
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    Some(Invoice { terms, claims: [], paid: 0, reserve: 0, closed: False }),
    Draw { claim },
    helpers.mock_output_reference(0),
    tx,
  )
}

test authorized_draw() {
  let claim = test_claim()
  check_draw(claim, fixture(claim, [supplier_key, lender_key]))
}

test reject_unsigned_supplier() fail {
  let claim = test_claim()
  check_draw(claim, fixture(claim, [lender_key]))
}

test reject_unsigned_lender() fail {
  let claim = test_claim()
  check_draw(claim, fixture(claim, [supplier_key]))
}

test reject_draw_over_shared_limit() fail {
  let claim = Claim {
    ..test_claim(),
    principal: 801,
    lender_due: 810,
    recourse: 81,
  }
  check_draw(claim, fixture(claim, [supplier_key, lender_key]))
}

test reject_missing_supplier_payment() fail {
  let claim = test_claim()
  let tx = fixture(claim, [supplier_key, lender_key])
  check_draw(claim, Transaction { ..tx, outputs: list.take(tx.outputs, 1) })
}

test reject_funding_at_maturity() fail {
  let claim = test_claim()
  let tx = fixture(claim, [supplier_key, lender_key])
  check_draw(
    claim,
    Transaction { ..tx, validity_range: interval.between(100000, 110000) },
  )
}

test reject_paused_draw() fail {
  let claim = test_claim()
  check_draw(
    claim,
    helpers.with_settings(fixture(claim, [supplier_key, lender_key]), True),
  )
}

test reject_missing_settings() fail {
  let claim = test_claim()
  let tx = fixture(claim, [supplier_key, lender_key])
  check_draw(claim, Transaction { ..tx, reference_inputs: [] })
}

test reject_holdback_siphon() fail {
  let claim = test_claim()
  let tx = fixture(claim, [supplier_key, lender_key])
  expect [continuation, payout] = tx.outputs
  check_draw(
    claim,
    Transaction {
      ..tx,
      outputs: [
        transaction.Output {
          ..continuation,
          value: continuation.value |> assets.add(test_currency, "USD", -1),
        },
        payout,
      ],
    },
  )
}

test reject_changed_face() fail {
  let claim = test_claim()
  let tx = fixture(claim, [supplier_key, lender_key])
  expect [continuation, payout] = tx.outputs
  let terms = Terms { ..test_terms(), face: 2000 }
  check_draw(
    claim,
    Transaction {
      ..tx,
      outputs: [
        transaction.Output {
          ..continuation,
          datum: InlineDatum(
            Invoice {
              terms,
              claims: [claim],
              paid: 0,
              reserve: 0,
              closed: False,
            },
          ),
        },
        payout,
      ],
    },
  )
}

test reject_redirected_marker() fail {
  let claim = test_claim()
  let tx = fixture(claim, [supplier_key, lender_key])
  expect [continuation, payout] = tx.outputs
  check_draw(
    claim,
    Transaction {
      ..tx,
      outputs: [
        transaction.Output {
          ..continuation,
          address: address.from_verification_key(lender_key),
        },
        payout,
      ],
    },
  )
}

test reject_duplicate_payout() fail {
  let claim = test_claim()
  let tx = fixture(claim, [supplier_key, lender_key])
  expect [continuation, payout] = tx.outputs
  check_draw(
    claim,
    Transaction { ..tx, outputs: [continuation, payout, payout] },
  )
}

fn initialization_tx(
  signers: List<VerificationKeyHash>,
  amount: Int,
) -> Transaction {
  let policy = helpers.test_policy_id
  Transaction {
    ..transaction.placeholder,
    inputs: [helpers.mock_input(helpers.mock_output_reference(8))],
    extra_signatories: signers,
    mint: assets.from_asset(policy, #"", amount),
    outputs: [
      transaction.Output {
        address: from_script(policy),
        value: assets.from_lovelace(3000000) |> assets.add(policy, #"", amount),
        datum: InlineDatum(Registry { used: [] }),
        reference_script: None,
      },
    ],
  }
}

fn check_initialize(tx: Transaction) -> Bool {
  receivable.mint(
    helpers.mock_output_reference(8),
    helpers.test_settings_policy,
    test_currency,
    "USD",
    helpers.test_settings_policy,
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    #"",
    helpers.test_policy_id,
    tx,
  )
}

test initialize_buyer_registry() {
  check_initialize(initialization_tx([helpers.test_settings_policy], 1))
}

test reject_registry_without_buyer() fail {
  check_initialize(initialization_tx([], 1))
}

test reject_registry_overmint() fail {
  expect check_initialize(initialization_tx([helpers.test_settings_policy], 2))
  True
}

test reject_registry_without_seed() fail {
  let tx = initialization_tx([helpers.test_settings_policy], 1)
  check_initialize(Transaction { ..tx, inputs: [] })
}
