use aiken/collection/list
use aiken/crypto.{VerificationKeyHash, blake2b_256}
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{Credential, VerificationKey, from_script}
use cardano/assets.{AssetName, PolicyId, lovelace_of}
use cardano/transaction.{InlineDatum, Output, Transaction}
use contracts_library/authorization
use contracts_library/settings/utils.{get_settings_datum}
use finance
use helpers
use invoice_types.{Accepted, State, Terms}

pub type Parameters {
  paused: Bool,
  buyer: VerificationKeyHash,
  advance_bps: Int,
  exposure_cap: Int,
  recourse_bps: Int,
  origination_bps: Int,
  spread_share_bps: Int,
  curve: finance.Curve,
}

pub type Settings {
  params: Parameters,
}

pub type Loan {
  marker: AssetName,
  terms: Terms,
  quote: finance.Quote,
  repaid: Int,
}

pub type Tag {
  book: PolicyId,
  invoice: AssetName,
  role: Int,
}

pub fn read(tx: Transaction, policy: PolicyId, name: AssetName) -> Parameters {
  let datum = get_settings_datum(tx, policy, name)
  expect settings: Settings = datum.current
  let p = settings.params
  expect p.advance_bps > 0 && p.advance_bps <= 10_000 && p.exposure_cap > 0
  expect
    p.recourse_bps >= 1000 && p.recourse_bps <= 2000 && p.origination_bps >= 0 && p.origination_bps <= 10_000 && p.spread_share_bps >= 0 && p.spread_share_bps <= 10_000
  expect
    p.curve.base >= 0 && p.curve.slope1 >= 0 && p.curve.slope2 >= 0 && p.curve.base + p.curve.slope1 + p.curve.slope2 <= 10000 && p.curve.optimal > 0 && p.curve.optimal < 10_000
  p
}

pub fn authorized(credential: Credential, tx: Transaction) -> Bool {
  authorization.is_authorized(credential, tx.extra_signatories, tx.withdrawals)
}

pub fn draw(
  tx: Transaction,
  pool: PolicyId,
  book: PolicyId,
  cash: Int,
  config: Parameters,
) -> Loan {
  expect [invoice] = list.filter(
    tx.inputs,
    fn(i) { i.output.address == from_script(book) },
  )
  expect InlineDatum(raw) = invoice.output.datum
  expect state: State = raw
  expect Accepted { terms } = state
  let marker = blake2b_256(bytearray.concat(terms.buyer, terms.payable_digest))
  expect assets.has_nft_strict(invoice.output.value, book, marker)
  expect
    terms.buyer == config.buyer && terms.financier == pool && terms.advance <= cash && terms.advance <= config.exposure_cap && terms.advance == finance.advance(
      terms.face,
      config.advance_bps,
    )
  expect authorized(VerificationKey(terms.supplier), tx)
  expect interval.Finite(start) = tx.validity_range.lower_bound.bound_type
  expect interval.Finite(end) = tx.validity_range.upper_bound.bound_type
  expect start <= end && end - start <= 120_000 && end < terms.due_at
  let days = ( terms.due_at - start + 86_399_999 ) / 86_400_000
  let util = finance.utilization(cash - terms.advance, terms.advance)
  let q = finance.quote(
    terms.advance,
    finance.rate(config.curve, util),
    days,
    config.recourse_bps,
    config.origination_bps,
    config.spread_share_bps,
  )
  expect q.principal > q.recourse && q.lender_due + q.fee_due <= terms.face
  Loan { marker, terms, quote: q, repaid: 0 }
}

pub fn payout(
  outputs: List<Output>,
  tag: Tag,
  key: VerificationKeyHash,
  currency: PolicyId,
  unit: AssetName,
  amount: Int,
) -> Bool {
  let tagged = list.filter(outputs, fn(o) { o.datum == InlineDatum(tag) })
  if amount == 0 {
    list.is_empty(tagged)
  } else {
    expect [o] = tagged
    o.address.payment_credential == VerificationKey(key) && o.reference_script == None && o.value == assets.add(
      assets.from_lovelace(lovelace_of(o.value)),
      currency,
      unit,
      amount,
    )
  }
}

pub fn collateral(loan: Option<Loan>) -> Int {
  when loan is {
    None -> 0
    Some(l) -> l.quote.recourse + l.repaid
  }
}

fn sample_params() -> Parameters {
  Parameters {
    paused: False,
    buyer: helpers.test_policy_id,
    advance_bps: 8000,
    exposure_cap: 800000,
    recourse_bps: 1000,
    origination_bps: 100,
    spread_share_bps: 2000,
    curve: finance.Curve { base: 200, slope1: 600, slope2: 1500, optimal: 8000 },
  }
}

fn draw_fixture(config: Parameters, signers: List<VerificationKeyHash>) -> Loan {
  let book = helpers.test_settings_policy
  let pool = #"77777777777777777777777777777777777777777777777777777777"
  let t = Terms {
    buyer: helpers.test_policy_id,
    supplier: helpers.test_policy_id,
    financier: pool,
    payable_digest: #"0000000000000000000000000000000000000000000000000000000000000000",
    face: 1000000,
    advance: 800000,
    due_at: 60000,
  }
  let marker = blake2b_256(bytearray.concat(t.buyer, t.payable_digest))
  let output = transaction.Output {
    address: from_script(book),
    value: assets.add(assets.from_lovelace(4000000), book, marker, 1),
    datum: InlineDatum(Accepted { terms: t }),
    reference_script: None,
  }
  let tx = Transaction {
    ..transaction.placeholder,
    inputs: [
      transaction.Input {
        output,
        output_reference: helpers.mock_output_reference(0),
      },
    ],
    extra_signatories: signers,
    validity_range: interval.between(0, 30000),
  }
  draw(tx, pool, book, 1000000, config)
}

test accepted_draw_at_cap() {
  draw_fixture(sample_params(), [helpers.test_policy_id]).quote.lender_due == 800140
}

test reject_buyer_cap_one_unit_low() fail {
  draw_fixture(
    Parameters { ..sample_params(), exposure_cap: 799999 },
    [helpers.test_policy_id],
  ).quote.lender_due == 800140
}

test reject_missing_supplier_consent() fail {
  draw_fixture(sample_params(), []).quote.lender_due == 800140
}
