# Demo script

1. Start with one supplier’s approved payable. Use a synthetic reference only. Run `just verify` to start a new local ledger and build the evidence. It includes the generated Settings wait windows.
2. Show the buyer acceptance transaction and the marker it minted. In the supplier view, the wallet signs the draw. The accepted output and the pool are consumed together. Explain the 800,000 gross advance, 80,000 holdback and 720,000 usable proceeds.
3. Show the lender view. Two equal deposits fund the first three examples. The last uses a single depositor. Shares can redeem after the loan closes.
4. Compare the four indexed close transactions in the replay output. Show lender cash, remaining reserve, tagged supplier proceeds and protocol fee. Point to the default case and the test enforcing loss order.
5. Open [SECURITY.md](SECURITY.md) and [LIMITS.md](LIMITS.md). Explain what a buyer signature establishes and what still depends on collections outside Cardano. The customer segment and pricing are hypotheses.
6. Open the hosted [network status](https://invoice-flow-odunayo.vercel.app/status) and [receipt verifier](https://invoice-flow-odunayo.vercel.app/verify-receipts). Select **Verify published scenario**. The expected close credits are 800,140 to lenders, 271,825 to the supplier, 8,035 to the protocol, and 20,000 remaining in reserve. The published evidence reaches settlement. Check access from a signed-out browser before sharing the site.
7. If hosted funding is configured and enabled, create a burner wallet, request test ADA, and set up the three demo roles. Otherwise present the confirmed receipt and the four private-ledger outputs. [Hosting checks](HOSTING.md)
