use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{PolicyId}
use cardano/transaction.{OutputReference, Transaction, placeholder}
use helpers

pub const token_name = "TEST_USD"

pub const test_supply = 1_000_000_000_000

validator test_usd(seed: OutputReference, issuer: VerificationKeyHash) {
  mint(_redeemer: Data, policy: PolicyId, tx: Transaction) {
    list.has(tx.extra_signatories, issuer) && list.any(
      tx.inputs,
      fn(input) { input.output_reference == seed },
    ) && dict.to_pairs(assets.tokens(tx.mint, policy)) == [
      Pair(token_name, test_supply),
    ]
  }

  else(_) {
    fail
  }
}

test issue_explicitly_named_devnet_currency() {
  let seed = helpers.mock_output_reference(0)
  let signer = helpers.test_settings_policy
  let tx = Transaction {
    ..placeholder,
    inputs: [helpers.mock_input(seed)],
    extra_signatories: [signer],
    mint: assets.from_asset(helpers.test_policy_id, token_name, test_supply),
  }
  test_usd.mint(seed, signer, "", helpers.test_policy_id, tx)
}

test reject_without_original_seed() fail {
  let seed = helpers.mock_output_reference(0)
  let signer = helpers.test_settings_policy
  let tx = Transaction {
    ..placeholder,
    extra_signatories: [signer],
    mint: assets.from_asset(helpers.test_policy_id, token_name, test_supply),
  }
  test_usd.mint(seed, signer, "", helpers.test_policy_id, tx)
}
