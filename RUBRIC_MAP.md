# Judging evidence

| Criterion | What to inspect |
| --- | --- |
| Technical execution | [Credit state machine](on-chain/validators/liquidity.ak), [pricing and settlement](on-chain/lib/finance.ak), [two-script draw builder](off-chain/src/liquidity.ts) |
| Innovation | Buyer-scoped accepted payable and single-use funding combined with deterministic recourse, reserve and lender loss allocation. The project’s new components and inherited code are separated in [provenance](PROVENANCE.md). |
| Completion | [Four ledger scenarios](off-chain/src/core-replay.ts), [read-only confirmation](off-chain/src/receipt.ts), [wallet UI](off-chain/web/main.ts) and [verification status](JUDGES.md). Public setup transactions and scenario coverage are listed in the verification record. |
| Security | [Threat model](THREAT_MODEL.md), [controls, one-condition rejection cases and properties](SECURITY.md). All code remains unaudited. |
| Tools | First-commit cardano-init scaffold, pin-matched ContractsLibrary Settings and authorization, withdraw-zero registration, MeshJS and Yaci. [Sources](PROVENANCE.md) · [Friction](FRICTION.md) |
| Business proposition | [Customer hypothesis, fee mechanics, observed fixture economics and discovery log](BUSINESS.md) |
