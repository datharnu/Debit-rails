use aiken/crypto.{VerificationKeyHash}

pub type Action {
  Deposit { lender: VerificationKeyHash, amount: Int }
  Withdraw { lender: VerificationKeyHash, shares: Int }
  Reserve { amount: Int }
  Draw
  Pay { amount: Int }
  Close
  Freeze
  Resume
}
