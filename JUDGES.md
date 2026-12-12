# Judge checks

| Claim | Command | Expected evidence |
| --- | --- | --- |
| Compiled validator and typed SDK | `just build` | Aiken writes the CIP-57 blueprint and TypeScript compiles. |
| Registered payable terms, duplicate rejection, and one advance | `CARDANO_INIT_REQUIRE_DEVNET=1 just test` | Aiken validator checks and the local InvoiceFlow flow pass. The integration case emits its Settings, registry, acceptance and funding transaction IDs. |
| Start the browser console | `just frontend` | Vite serves the role views locally on port 4173. When configured, the server proxies requests to Demeter Preprod. |
| Check the sponsor service and network | `just preprod-check` | After the runner supplies a valid port key, Demeter returns the genesis data for preprod (network magic 1). |

Preprod transaction replay and deployment evidence are pending and cannot yet be verified.

## Core verification

Run `just verify` from the entry root with Node 22, just, Aiken v1.1.24 and Yaci DevKit 0.12.0 available. It runs the build and strict ephemeral devnet suite. The local harness signs synthetic transactions, waits for inclusion, and checks actual outputs against predetermined fixtures. The bundled scaffold also runs its two three-minute Settings waits. To repeat the randomized checks with 500 samples per property, run `cd on-chain && aiken check -D --max-success 500`.

The four rows below came from the same private Yaci run. Each close was queried again to check its antecedent input, pool balances, marked invoice, payout tags and lender redemption. Raw TEST_USD units are used throughout. The lender column is the amount credited to lender cash at settlement. The last column identifies a private-ledger transaction.

| Scenario | Lender cash credit | Supplier | Protocol fee | Reserve remaining | Local close transaction |
| --- | ---: | ---: | ---: | ---: | --- |
| full | 800140 | 271825 | 8035 | 20000 | `6afa970adbce873f982fced7cc159c560290dfc2fc64835402c87fd5e1d7e4f8` |
| partial | 800140 | 0 | 0 | 14860 | `d8f50ee3a5e14284c8318d84ab189e2620c051bda336474a731e8072926d0e73` |
| default | 100000 | 0 | 0 | 0 | `e561f46755dd08b99ce2d281ebf771b43f6a02ae7eddcc707388810b2f0a2145` |
| single-lender | 800140 | 271825 | 8035 | 20000 | `05ad8f0529261165f4fc31fef06aba378d806f49e77eb4a1604ac0ade4caa0e7` |

## M1 local devnet evidence

These IDs came from the disposable Yaci devnet. Rerunning the strict test generates new IDs and prints the exact supplier payment.

| Action | Observed transaction ID |
| --- | --- |
| ContractsLibrary Settings | `1631beb7efaf9dd5742a3ce0db8cfc26f38964bbea62cadc5d842b6ac2d63318` |
| Initialize registry | `e51f00c75cb08b6cacf0a11da8451e282755fca62c14220266956039d8478e31` |
| Sign and accept payable | `c838cec1f180726a67e9389f436b03ca828050f3e3f88eab1d34669422b7234d` |
| Fund contract and pay supplier | `f786eb859432b3030609d7de1ee9425a9ff7efd6967d178977bffb95edd182dc` |

Observed supplier payment: 8,000,000 lovelace. Aiken checked the negative funding transition and the SDK refused to build a second funding transaction.

## Public Preprod

1. Copy `.env.example` to the ignored `.env.local`. Configure the Demeter Preprod Blockfrost port and run `just preprod-check`. Run `just frontend` from a second terminal. Keep the provider key and all wallet mnemonics private.
2. For a **new deployment**, configure three distinct disposable Preprod-only signing wallets. The buyer supplies faucet tADA for fees, collateral, seed outputs and the test-wallet outputs. Use multiple UTxOs, including one suitable for collateral. The local harness funded this wallet with 1,010 test ADA. Public funding requirements vary with protocol parameters. A dry wallet cannot deploy. Run `just preprod-replay`. The driver verifies network magic 1 before signing, registers the arbiter if necessary, applies a delayed Settings proposal and waits for maturity in the partial and default cases. It writes confirmed public metadata incrementally to `preprod-run-*/receipts.jsonl`. A new invocation creates an independent deployment.
3. Set `INVOICEFLOW_PREPROD_DEPLOYMENT` to a receipt's public `book` object, `INVOICEFLOW_PREPROD_POOL` to its `pool` object and `INVOICEFLOW_PREPROD_TREASURY_ADDRESS` to its treasury address. Restart the frontend. Review a quote in the supplier wallet before signing. Input and output values are raw test-token units.
4. To **verify existing receipts**, use the provider key and the published receipt file with `just verify-receipts path/to/receipts.jsonl`. The verifier reads confirmed inputs and outputs. No signing wallet or new transactions are needed.

Public Preprod evidence and team-member attribution remain pending. These local receipts cannot be verified on a public explorer.

## Clean-checkout result

At core commit `de49f10`, `just verify` exited 0. The full ledger run passed 12 tests across five files in 575.38 seconds. The four-scenario case took 181.227 seconds. A separate 500-sample run passed 49 Aiken tests, including three properties, with zero warnings. Chrome exercised all four frontend role selectors on loopback. Demeter’s configured port answered the authenticated genesis check with network magic 2 (Preview). Preprod requires magic 1. The deployment guard stopped before signing.
