use aiken/collection/list
use aiken/fuzz
use aiken/math.{max, min}

const bps = 10_000

pub type Curve {
  base: Int,
  slope1: Int,
  slope2: Int,
  optimal: Int,
}

pub type Pool {
  available: Int,
  outstanding: Int,
  shares: Int,
}

pub fn utilization(available: Int, outstanding: Int) -> Int {
  expect available >= 0 && outstanding >= 0
  let capital = available + outstanding
  if capital == 0 {
    0
  } else {
    outstanding * bps / capital
  }
}

pub fn rate(curve: Curve, utilization_bps: Int) -> Int {
  let Curve { base, slope1, slope2, optimal } = curve
  expect base >= 0 && slope1 >= 0 && slope2 >= 0
  expect optimal > 0 && optimal < bps
  expect utilization_bps >= 0 && utilization_bps <= bps
  base + slope1 * min(utilization_bps, optimal) / optimal + slope2 * max(
    0,
    utilization_bps - optimal,
  ) / ( bps - optimal )
}

pub fn advance(face: Int, advance_bps: Int) -> Int {
  expect face > 0 && advance_bps > 0 && advance_bps <= bps
  face * advance_bps / bps
}

pub fn recourse(principal: Int, recourse_bps: Int) -> Int {
  expect principal > 0 && recourse_bps >= 1_000 && recourse_bps <= 2_000
  ( principal * recourse_bps + bps - 1 ) / bps
}

pub fn deposit_shares(pool: Pool, value: Int) -> Int {
  expect
    value > 0 && pool.available >= 0 && pool.outstanding >= 0 && pool.shares >= 0
  let equity = pool.available + pool.outstanding
  if pool.shares == 0 {
    expect equity == 0
    value
  } else {
    expect equity > 0
    let shares = value * pool.shares / equity
    expect shares > 0
    shares
  }
}

pub fn withdraw_value(pool: Pool, shares_to_burn: Int) -> Int {
  expect pool.available >= 0 && pool.outstanding >= 0
  expect shares_to_burn > 0 && shares_to_burn <= pool.shares
  let value = shares_to_burn * ( pool.available + pool.outstanding ) / pool.shares
  expect value > 0 && value <= pool.available
  value
}

test kink_and_cap() {
  let terms = Curve { base: 200, slope1: 600, slope2: 1500, optimal: 8000 }
  rate(terms, 0) == 200 && rate(terms, 8000) == 800 && rate(terms, 10000) == 2300
}

test recourse_rounds_up() {
  advance(101, 8000) == 80 && recourse(101, 1000) == 11
}

test shares_and_cash_limit() {
  let pool = Pool { available: 60, outstanding: 40, shares: 50 }
  deposit_shares(pool, 20) == 10 && withdraw_value(pool, 15) == 30
}

test locked_outstanding_cannot_be_withdrawn() fail {
  withdraw_value(Pool { available: 60, outstanding: 40, shares: 50 }, 50) == 100
}

pub type Quote {
  principal: Int,
  recourse: Int,
  lender_due: Int,
  fee_due: Int,
  rate_bps: Int,
}

pub fn quote(
  principal: Int,
  annual_rate: Int,
  days: Int,
  recourse_bps: Int,
  origination_bps: Int,
  spread_share_bps: Int,
) -> Quote {
  expect
    principal > 0 && days > 0 && days <= 365 && annual_rate >= 0 && origination_bps >= 0 && spread_share_bps >= 0 && spread_share_bps <= bps
  let gross = principal * annual_rate * days / ( 365 * bps )
  let share = gross * spread_share_bps / bps
  Quote {
    principal,
    recourse: recourse(principal, recourse_bps),
    lender_due: principal + gross - share,
    fee_due: principal * origination_bps / bps + share,
    rate_bps: annual_rate,
  }
}

pub type Settlement {
  lender: Int,
  protocol: Int,
  supplier: Int,
  reserve: Int,
  recourse_loss: Int,
  reserve_loss: Int,
  lender_loss: Int,
}

pub fn settle(
  repaid: Int,
  deposit: Int,
  reserve_cash: Int,
  lender_due: Int,
  fee_due: Int,
) -> Settlement {
  expect
    list.all(
      [repaid, deposit, reserve_cash, lender_due, fee_due],
      fn(n) { n >= 0 },
    )
  let shortfall = max(0, lender_due - repaid)
  let recourse_loss = min(deposit, shortfall)
  let reserve_loss = min(reserve_cash, shortfall - recourse_loss)
  let surplus = max(0, repaid - lender_due)
  let protocol = min(surplus, fee_due)
  Settlement {
    lender: min(repaid, lender_due) + recourse_loss + reserve_loss,
    protocol,
    supplier: deposit - recourse_loss + surplus - protocol,
    reserve: reserve_cash - reserve_loss,
    recourse_loss,
    reserve_loss,
    lender_loss: shortfall - recourse_loss - reserve_loss,
  }
}

fn amounts() {
  let n = fuzz.int_between(0, 1_000_000_000)
  fuzz.tuple5(n, n, n, n, n)
}

test waterfall_conservation(inputs via amounts()) {
  let (repayment, deposit, reserve, lender, fee) = inputs
  let out = settle(repayment, deposit, reserve, lender, fee)
  out.lender + out.protocol + out.supplier + out.reserve == repayment + deposit + reserve
}

test waterfall_nonnegative(inputs via amounts()) {
  let (repayment, deposit, reserve, lender, fee) = inputs
  let out = settle(repayment, deposit, reserve, lender, fee)
  list.all(
    [
      out.lender,
      out.protocol,
      out.supplier,
      out.reserve,
      out.recourse_loss,
      out.reserve_loss,
      out.lender_loss,
    ],
    fn(n) { n >= 0 },
  )
}

test waterfall_priority(inputs via amounts()) {
  let (repayment, deposit, reserve, lender, fee) = inputs
  let out = settle(repayment, deposit, reserve, lender, fee)
  out.lender + out.lender_loss == lender && (
    out.protocol == 0 || out.lender == lender
  ) && ( out.reserve_loss == 0 || out.recourse_loss == deposit ) && (
    out.lender_loss == 0 || out.reserve_loss == reserve && out.recourse_loss == deposit
  )
}
