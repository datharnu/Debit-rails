# Threat model

The secured assets are lender TEST_USD, supplier recourse, escrowed repayments and the prefunded reserve. Trust begins with published policy IDs, an authorized buyer's signing key and the operator's choice of credit Settings. An indexer can omit or delay outputs. Wallet signatures and validators determine which state transitions succeed.

| Actor or failure | Impact | Boundary |
| --- | --- | --- |
| Dishonest buyer and supplier | A valid signature on a fictitious or externally pledged payable | Allowlist, buyer-shard cap, recourse and reserve bound financial exposure within the deployment. Collection rights and delivery verification are off-chain. |
| Compromised operator | A future configuration could authorize worse pricing or stop new draws | Settings requires a proposal and delayed apply. Existing loan terms are snapshotted. Pay, close and eligible redemptions remain available without Settings. |
| Compromised arbiter | A registered script and signer can freeze new business | The freeze role cannot redirect cash or settle a dispute. Resume requires the administrator. |
| Competing transaction builders | A signed transaction can become stale or a payment can race a default close | A pool has one consumed canonical UTxO per transition. The ledger chooses one ordering. Clients must review the latest quote before signing again. |
| Fake receipt or wrong provider network | A screen could show an unrelated transfer as settlement | Read-only receipt verification checks linked input references, invoice and pool tokens, exact payout tags, reserve backing and four independent fixture expectations. Signing and verification use the Preprod genesis check. |

[Regression evidence](SECURITY.md) · [Operating limits](LIMITS.md)

## Security roadmap

Obtain independent review of the validators, wallet UX and deployment procedure. Establish operational key recovery, credential separation, private reporting and monitored reserve/exposure thresholds before a real-money pilot. Any bounty or mainnet spending requires separate approval.
