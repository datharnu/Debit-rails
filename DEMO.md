# Demo script

1. Start with one supplier’s approved payable. Use a synthetic reference only. Run `just verify` to start a new local ledger and build the evidence. It includes the generated Settings wait windows.
2. Show the buyer acceptance transaction and the marker it minted. In the supplier view, the wallet signs the draw. The accepted output and the pool are consumed together. Explain the 800,000 gross advance, 80,000 holdback and 720,000 usable proceeds.
3. Show the lender view. Two equal deposits fund the first three examples. The last uses a single depositor. Shares can redeem after the loan closes.
4. Compare the four indexed close transactions in the replay output. Show lender cash, remaining reserve, tagged supplier proceeds and protocol fee. Point to the default case and the test enforcing loss order.
5. Open [SECURITY.md](SECURITY.md) and [LIMITS.md](LIMITS.md). Explain what a buyer signature establishes and what still depends on collections outside Cardano. The customer segment and pricing are hypotheses.
6. For public verification, start `just frontend` with a Demeter key and run `just verify-receipts path/to/receipts.jsonl` against published Preprod receipts when available. The read-only command needs no signing wallet. The public setup transactions are listed in [JUDGES.md](JUDGES.md). A complete settlement manifest contains four distinct scenario receipts.
