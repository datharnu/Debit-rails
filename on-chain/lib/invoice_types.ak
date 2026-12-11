use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{AssetName}

pub type Terms {
  buyer: VerificationKeyHash,
  supplier: VerificationKeyHash,
  financier: VerificationKeyHash,
  payable_digest: ByteArray,
  face: Int,
  advance: Int,
  due_at: Int,
}

pub type State {
  Registry { used: List<AssetName> }
  Accepted { terms: Terms }
  Funded { terms: Terms }
}
