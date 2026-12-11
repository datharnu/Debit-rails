# Judge checks

| Claim | Command | Expected evidence |
| --- | --- | --- |
| Compiled validator and typed SDK | `just build` | Aiken writes the CIP-57 blueprint and TypeScript compiles. |
| Registered payable terms, duplicate rejection, and one advance | `CARDANO_INIT_REQUIRE_DEVNET=1 just test` | Aiken validator checks and the local InvoiceFlow flow pass. The integration case emits its Settings, registry, acceptance and funding transaction IDs. |
| Start the browser console | `just frontend` | Vite serves the role views locally on port 4173. When configured, the server proxies requests to Demeter Preprod. |
| Check the sponsor service and network | `just preprod-check` | After the runner supplies a valid port key, Demeter returns the genesis data for preprod (network magic 1). |

Preprod transaction replay and deployment evidence are pending and cannot yet be verified.

## M1 local devnet evidence

These IDs came from the disposable Yaci devnet. Rerunning the strict test generates new IDs and prints the exact supplier payment.

| Action | Observed transaction ID |
| --- | --- |
| ContractsLibrary Settings | `1631beb7efaf9dd5742a3ce0db8cfc26f38964bbea62cadc5d842b6ac2d63318` |
| Initialize registry | `e51f00c75cb08b6cacf0a11da8451e282755fca62c14220266956039d8478e31` |
| Sign and accept payable | `c838cec1f180726a67e9389f436b03ca828050f3e3f88eab1d34669422b7234d` |
| Fund contract and pay supplier | `f786eb859432b3030609d7de1ee9425a9ff7efd6967d178977bffb95edd182dc` |

Observed supplier payment: 8,000,000 lovelace. Aiken checked the negative funding transition and the SDK refused to build a second funding transaction.
