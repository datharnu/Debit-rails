use aiken/collection/pairs
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Credential, VerificationKey}
use cardano/certificate.{Certificate}
use cardano/transaction.{Transaction}
use contracts_library/authorization
use contracts_library/withdraw_zero
use helpers

validator freeze_authority(arbiter: VerificationKeyHash) {
  publish(_r: Data, certificate: Certificate, _tx: Transaction) {
    withdraw_zero.accept_registration(certificate)
  }

  withdraw(_r: Data, credential: Credential, tx: Transaction) {
    pairs.get_first(tx.withdrawals, credential) == Some(0) && authorization.is_authorized(
      VerificationKey(arbiter),
      tx.extra_signatories,
      tx.withdrawals,
    )
  }

  else(_) {
    fail
  }
}

fn attempt(amount: Int, signers: List<VerificationKeyHash>) -> Bool {
  let credential = address.Script(helpers.test_settings_policy)
  let tx = Transaction {
    ..transaction.placeholder,
    extra_signatories: signers,
    withdrawals: [Pair(credential, amount)],
  }
  freeze_authority.withdraw(helpers.test_policy_id, "", credential, tx)
}

test arbiter_approves_freeze() {
  attempt(0, [helpers.test_policy_id])
}

test reject_unsigned_freeze() fail {
  attempt(0, [])
}

test reject_nonzero_withdrawal() fail {
  attempt(1, [helpers.test_policy_id])
}
