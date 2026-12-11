# Rubric map

| Criterion | Current evidence and next check |
| --- | --- |
| Technical execution | Typed Aiken state machine, parameterized deployment, MeshJS transaction builders and strict local devnet checks in [JUDGES.md](JUDGES.md). |
| Innovation | A single canonical buyer-signed payable can become an independently verifiable advance. Pool pricing competition is planned. |
| Completion | Run all commands in [JUDGES.md](JUDGES.md). Public deployment and repayment flow are pending. |
| Security | Duplicate marker, wrong signer, missing supplier payment, time bounds and authenticated Settings are covered in Aiken. See [THREAT_MODEL.md](THREAT_MODEL.md). |
| Tools | First commit verifies cardano-init scaffold. Pinned ContractsLibrary supplies the Settings validator and signing-authorization helpers. Demeter supplies the intended Preprod endpoint. See [PROVENANCE.md](PROVENANCE.md). |
