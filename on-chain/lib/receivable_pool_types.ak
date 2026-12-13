use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{AssetName}
use receivable_v2.{Claim}

pub type Position {
  key: VerificationKeyHash,
  shares: Int,
}

pub type Loan {
  invoice: AssetName,
  claim: Claim,
}

pub type State {
  available: Int,
  shares: Int,
  positions: List<Position>,
  loan: Option<Loan>,
  frozen: Bool,
}

pub type Action {
  Deposit { lender: VerificationKeyHash, amount: Int }
  Withdraw { lender: VerificationKeyHash, shares: Int }
  Draw { invoice: AssetName, claim: Claim }
  Collect
  Freeze
  Resume
}
