# Limits and remaining work

- The available flow is an allowlisted buyer accepting a fixed payable and a named financier sending a bilateral lovelace advance. It is a testnet prototype and has no independent audit.
- The marker prevents repeat financing inside the same InvoiceFlow deployment on Cardano. It cannot see off-chain financing or registrations under another policy. Use the buyer's stable payable ID when generating the digest.
- Buyer acceptance is an attestation. Goods delivery is off-chain, and code cannot force a buyer to pay. The initial allowlist reduces who may attest. Supplier recourse, holdbacks and exposure caps are not built and would not eliminate collusion.
- One buyer key is configured at deployment. Each registry stores at most 64 permanent markers. The registry serializes acceptance.
- The demo assumes control of the relevant test wallets. No market depth or live borrower demand is claimed.
- Not built: M2 standing liquidity pool, share accounting, rate and exposure enforcement; M3 repayment waterfall; M4 partial repayment, defaults and recourse; M5 auction; M6 dispute window and arbitration; M7 senior/junior and vault; M8 indexed portfolio views and complete replay; M9 final submission package.
- Live Demeter Preprod deployment, script addresses, policy IDs and replay transactions are pending the provisioned Preprod port and a funded test wallet. Local devnet transactions are not public Preprod transactions.
