use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{AssetName}
use credit
use receivable_v2.{Claim}

pub type Position {
  key: VerificationKeyHash,
  shares: Int,
}

pub type Loan {
  invoice: AssetName,
  claim: Claim,
  applied_parameters: credit.Parameters,
}

pub type State {
  available: Int,
  shares: Int,
  positions: List<Position>,
  loan: Option<Loan>,
  frozen: Bool,
}
