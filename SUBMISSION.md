# Final submission form draft

**Project name**  
InvoiceFlow

**Team**  
Emmanuel Olagbemisoye, solo builder

**Public repository**  
https://github.com/datharnu/Debit-rails

**Final commit SHA**  
Enter the full SHA returned by `git rev-parse HEAD` on the final reviewed commit after it is pushed. The form judges that exact commit.

**Optional frontend URL**  
https://invoice-flow-odunayo.vercel.app  
Use this field once the live site has been verified from a signed-out browser.

**Project description**  
InvoiceFlow helps suppliers receive an advance against buyer-approved invoices on Cardano. The buyer signs invoice terms and the registry mints a unique marker. Funding consumes the accepted invoice and an authenticated buyer pool output atomically. The pool prices advances by utilization and enforces a per-pool exposure cap. Supplier recourse, a protocol reserve and lender capital absorb shortfalls in that order. Settlement preserves exact test-token balances and links payouts to their invoice.

**Verification**  
Run `just verify` from the repository root for the strict local ledger build and test suite. Four scenarios cover full repayment, partial repayment, default and a single lender on both private Yaci and public Cardano Preprod. A public Cardano Preprod full-repayment close confirms 800,140 units credited to lender cash, 271,825 to the supplier, 8,035 to protocol fees and 20,000 remaining in reserve. The four public receipts include first lender redemption. See JUDGES.md for transaction IDs and deployment limits. The prototype is unaudited and uses valueless TEST_USD.

**Tooling and original work**  
cardano-init generated the first commit. ContractsLibrary supplies delayed Settings, credential authorization and stake-script registration. MeshJS builds transactions and Yaci runs the private ledger. The invoice registry, buyer acceptance, funding and settlement rules, replay fixtures and wallet UI were built for InvoiceFlow. PROVENANCE.md lists sources and licenses.

**Business model**  
The initial customer hypothesis is a Lagos distributor with recurring suppliers and a financing partner. Proposed revenue is an origination fee and a share of financing income. BUSINESS.md contains a reproducible synthetic unit-economics example. Customer discovery has no entries yet.

**Code submission deadline**  
13 December 2026 at 18:00 UTC, or 14 December at 02:00 in Shanghai. [Organizer schedule](https://alwaystrue.io/hackathon) · [Official terms](https://alwaystrue.io/terms-hackathon)
