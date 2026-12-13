use aiken/collection/list
use aiken/fuzz
use aiken/math

pub type Claim {
  id: ByteArray,
  lender: ByteArray,
  principal: Int,
  lender_due: Int,
  fee_due: Int,
  recourse: Int,
}

pub type Capacity {
  face: Int,
  limit: Int,
  claims: List<Claim>,
}

/// Pure draw transition. Transaction authorization and asset checks belong to
/// the spending validator that will call this function.
pub fn add_claim(state: Capacity, claim: Claim) -> Capacity {
  let claims = list.concat(state.claims, [claim])
  expect state.face > 0 && state.limit > 0 && state.limit <= state.face
  expect list.length(claims) <= 32
  expect
    list.all(
      claims,
      fn(item) {
        item.id != #"" && item.lender != #"" && item.principal > 0 && item.lender_due >= item.principal && item.fee_due >= 0 && item.recourse >= 0 && item.recourse < item.principal && list.count(
          claims,
          fn(other) { other.id == item.id },
        ) == 1
      },
    )
  expect
    remaining(state.limit, list.map(claims, fn(item) { item.principal })) >= 0
  expect
    list.foldl(
      claims,
      0,
      fn(item, sum) { sum + item.lender_due + item.fee_due },
    ) <= state.face
  Capacity { ..state, claims }
}

fn first_claim() -> Claim {
  Claim {
    id: "a",
    lender: "pool-a",
    principal: 500,
    lender_due: 510,
    fee_due: 5,
    recourse: 50,
  }
}

test append_preserves_existing_claim() {
  let initial = Capacity { face: 1000, limit: 800, claims: [] }
  let first = first_claim()
  let second = Claim {
    id: "b",
    lender: "pool-b",
    principal: 300,
    lender_due: 306,
    fee_due: 3,
    recourse: 30,
  }
  add_claim(add_claim(initial, first), second).claims == [first, second]
}

test reject_duplicate_claim_id() fail {
  let first = first_claim()
  add_claim(Capacity { face: 2000, limit: 1800, claims: [first] }, first) == Capacity {
    face: 2000,
    limit: 1800,
    claims: [first, first],
  }
}

/// Allocate equal-ranking claims in immutable claim order.
pub fn allocate(dues: List<Int>, cash: Int) -> List<Int> {
  expect !list.is_empty(dues) && list.length(dues) <= 32
  expect list.all(dues, fn(due) { due > 0 })
  let total = list.foldl(dues, 0, fn(due, sum) { sum + due })
  expect cash >= 0 && cash <= total
  distribute(dues, cash, total, 0, 0)
}

fn distribute(
  dues: List<Int>,
  cash: Int,
  total: Int,
  cumulative: Int,
  allocated: Int,
) -> List<Int> {
  when dues is {
    [] -> []
    [due, ..rest] -> {
      let next = cumulative + due
      let target = cash * next / total
      [target - allocated, ..distribute(rest, cash, total, next, target)]
    }
  }
}

pub fn remaining(limit: Int, principals: List<Int>) -> Int {
  expect limit > 0 && list.length(principals) <= 32
  expect list.all(principals, fn(principal) { principal > 0 })
  let used = list.foldl(principals, 0, fn(principal, sum) { sum + principal })
  expect used <= limit
  limit - used
}

test short_payment_vector() {
  allocate([510, 306], 720) == [450, 270] && remaining(800, [500, 300]) == 0
}

test dust_vector() {
  allocate([510, 306], 1) == [0, 1]
}

test reject_capacity_overrun() fail {
  remaining(800, [500, 301]) == 0
}

test reject_empty_claims() fail {
  allocate([], 0) == []
}

fn portfolios() {
  fuzz.tuple(
    fuzz.list_between(fuzz.int_between(1, 1000000000000), 1, 32),
    fuzz.int_between(0, 1000000000000),
  )
}

test allocation_conserves_cash(input via portfolios()) {
  let (dues, seed) = input
  let total = list.foldl(dues, 0, fn(due, sum) { due + sum })
  let cash = seed % ( total + 1 )
  list.foldl(allocate(dues, cash), 0, fn(amount, sum) { amount + sum }) == cash
}

fn fair(dues: List<Int>, paid: List<Int>, cash: Int, total: Int) -> Bool {
  when (dues, paid) is {
    ([], []) -> True
    ([due, ..rest], [amount, ..amounts]) ->
      amount >= 0 && amount <= due && math.abs(amount * total - cash * due) < total && fair(
        rest,
        amounts,
        cash,
        total,
      )
    _ -> False
  }
}

test allocation_fairness(input via portfolios()) {
  let (dues, seed) = input
  let total = list.foldl(dues, 0, fn(due, sum) { due + sum })
  let cash = seed % ( total + 1 )
  fair(dues, allocate(dues, cash), cash, total)
}
