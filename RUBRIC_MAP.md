# Judging evidence

| Criterion | What to inspect |
| --- | --- |
| Technical execution | [Credit state machine](on-chain/validators/liquidity.ak), [pricing and settlement](on-chain/lib/finance.ak), [two-script draw builder](off-chain/src/liquidity.ts) |
| Innovation | Buyer-scoped accepted payable and single-use funding combined with deterministic recourse, reserve and lender loss allocation. The project’s new components and inherited code are separated in [provenance](PROVENANCE.md). |
| Completion | [Four ledger scenarios](off-chain/src/core-replay.ts), [read-only confirmation](off-chain/src/receipt.ts), [wallet UI](off-chain/web/main.ts) and [verification status](JUDGES.md). Four scenarios passed on private Yaci. The public full-repayment close is independently verifiable. The submission gate requires four complete public receipts. [Hosted receipt](https://invoice-flow-odunayo.vercel.app/verify-receipts) · [Submission gate](scripts/done-check.sh) |
| Security | [Threat model](THREAT_MODEL.md), [controls, one-condition rejection cases and properties](SECURITY.md). All code remains unaudited. |
| Tools | First-commit cardano-init scaffold, pin-matched ContractsLibrary Settings and authorization, withdraw-zero registration, MeshJS and Yaci. [Sources](PROVENANCE.md) · [Friction](FRICTION.md) |
| Business proposition | [Customer hypothesis, fee mechanics, observed fixture economics and discovery log](BUSINESS.md) |
