# Threat model

## M1 trust boundaries

- The deployment operator fixes the allowlisted buyer and authentic ContractsLibrary Settings identity. Buyers remain responsible for signing against their own payable system. A compromised buyer key can attest false invoices and requires a fresh deployment in this version.
- The verifier accepts only inline state wrapped by the NFT at the canonical script address. Registry keys are permanent and bounded. The finance transition preserves the same marker, terms and locked ADA.
- The acceptance and funding validators match the exact action, signer, invoice state and validity bounds. Funding requires one application input and an observable net ADA increase to the supplier credential.
- Shared deployment state permits concurrent transactions on separate invoice outputs. Registry registrations contend on one output, so clients must read it again after a stale-input failure.
- Off-chain services can present stale chain data or fabricate a UI label. Confirm exact terms and amounts through the signed transaction and chain evidence. The UI goes through a loopback server that retains the Demeter API key.
- The pool, waterfall and dispute controls require separate security review when implemented.

## Security roadmap

- Add property checks for asset conservation and randomized boundary cases as the pool and waterfall are introduced.
- Have an independent audit of validators, SDK transaction assembly and deployment procedures before production use.
- Add reporting instructions, a funded disclosure or bounty program once approved, and monitoring for unexpected policy mints, stalled state, configuration changes and settlement mismatches.
