# Open-source provenance

- The initial commit `095eeca88e836b6d715dae9d7ade4d32de0126f4` is the output of cardano-init v0.6.1. The generator repository is Apache-2.0. Its [starter templates](https://github.com/input-output-hk/cardano-init/tree/d2f47310b528a7e3818a5527cd1198009b8ad359/templates) supplied the initial Gift Card integration, Yaci lifecycle, Settings helper and CIP-57 blueprint wiring.
- The entry imports ContractsLibrary Aiken v0.2.0 at `14845802e638f57c1a241a667fcc3fda1ba042fe`, Apache-2.0. [Settings datum resolution](https://github.com/input-output-hk/contracts-library-aiken/blob/14845802e638f57c1a241a667fcc3fda1ba042fe/lib/contracts_library/settings/utils.ak) is used from `on-chain/lib/protocol_settings.ak`. The matching npm MeshJS package is v0.2.0, Apache-2.0, with source at `34747a100eb1be1c0477eec2ff09c2e76b9c614e`. [Authorization helpers](https://github.com/input-output-hk/contracts-library/tree/34747a100eb1be1c0477eec2ff09c2e76b9c614e/offchain/meshjs/lib) are used from `off-chain/src/invoice.ts`.
- The registered invoice state, mint conditions, funding rule, SDK and web UI are InvoiceFlow work. Third-party Factory, auction and splitter implementations supplied design research. Those templates are not incorporated in this version.
- MeshJS and TypeScript are Apache-2.0. Vite and Vitest are MIT. Noble Hashes is MIT. Package versions are recorded in `off-chain/package-lock.json`.

## Rechecked for the credit core

| Upstream and license | Pinned source and scope |
| --- | --- |
| ContractsLibrary catalog, Apache-2.0 | At `34747a100eb1be1c0477eec2ff09c2e76b9c614e`, the [catalog](https://github.com/input-output-hk/contracts-library/blob/34747a100eb1be1c0477eec2ff09c2e76b9c614e/README.md#contract-catalog) has no shipped invoice Factory, reverse auction, loss splitter or invoice lending validator. |
| ContractsLibrary Aiken, Apache-2.0 | At `14845802e638f57c1a241a667fcc3fda1ba042fe`, [Settings authentication](https://github.com/input-output-hk/contracts-library-aiken/blob/14845802e638f57c1a241a667fcc3fda1ba042fe/lib/contracts_library/settings/utils.ak), [credential authorization](https://github.com/input-output-hk/contracts-library-aiken/blob/14845802e638f57c1a241a667fcc3fda1ba042fe/lib/contracts_library/authorization.ak) and [registration-only certificate policy](https://github.com/input-output-hk/contracts-library-aiken/blob/14845802e638f57c1a241a667fcc3fda1ba042fe/lib/contracts_library/withdraw_zero.ak) are imported by the credit contracts. |
| ContractsLibrary MeshJS, Apache-2.0 | At `34747a100eb1be1c0477eec2ff09c2e76b9c614e`, [Settings operations](https://github.com/input-output-hk/contracts-library/blob/34747a100eb1be1c0477eec2ff09c2e76b9c614e/offchain/meshjs/lib/src/settings/settings.ts), [key and script authorization parts](https://github.com/input-output-hk/contracts-library/blob/34747a100eb1be1c0477eec2ff09c2e76b9c614e/offchain/meshjs/lib/src/authorization.ts) and [registration parts](https://github.com/input-output-hk/contracts-library/blob/34747a100eb1be1c0477eec2ff09c2e76b9c614e/offchain/meshjs/lib/src/withdraw_zero.ts) supply the reusable transaction components. |
| Cardano Foundation templates, MIT, reference only | At `cbc86fc5d5a25daece94666a9e6f1c48368c1c72`, [factory.ak](https://github.com/cardano-foundation/cardano-templates/blob/cbc86fc5d5a25daece94666a9e6f1c48368c1c72/factory/onchain/aiken/validators/factory.ak) checks product-policy membership, [product.ak](https://github.com/cardano-foundation/cardano-templates/blob/cbc86fc5d5a25daece94666a9e6f1c48368c1c72/factory/onchain/aiken/validators/product.ak) uses the configured product ID, and [factory_marker.ak](https://github.com/cardano-foundation/cardano-templates/blob/cbc86fc5d5a25daece94666a9e6f1c48368c1c72/factory/onchain/aiken/validators/factory_marker.ak) uses a seed for the factory marker. None implements this buyer/payable digest's permanent duplicate check. InvoiceFlow's application validators are original. |
| Test and browser dependencies | `aiken-lang/fuzz` v3.0.0 (Apache-2.0) provides property generators. `vite-plugin-node-polyfills` 0.24.0 (MIT) supplies the runtime adapters required by Mesh in the browser. JS transitive versions and licenses are recorded in the lockfile and package notices. |

InvoiceFlow's contributions comprise the registry and acceptance semantics, credit state and two-script draw, signed recourse, rate and integer settlement functions, buyer-shard accounting, tagged payout checks, wallet views and ledger replay. The test denomination represents no claim on an issuer.

## Additional imported components

| Use | Source and license |
| --- | --- |
| Aiken ledger types, interval and asset functions | [aiken-lang/stdlib, lib/cardano and lib/aiken](https://github.com/aiken-lang/stdlib/tree/dfdf5ffc4fa28896c075f06faf2bf6709a11cc5e/lib), Apache-2.0 |
| Property generators | [aiken-lang/fuzz, lib/aiken/fuzz.ak](https://github.com/aiken-lang/fuzz/blob/96b6ecea3669e5c71dfda40f5669872b1d9af11d/lib/aiken/fuzz.ak), Apache-2.0 |
| MeshJS wallet, builder and provider exports | [Mesh packages/mesh-core](https://github.com/MeshJS/mesh/tree/1f362f89f563a9e796a809ab809169b1cc37747e/packages/mesh-core), Apache-2.0 |
| Off-chain Blake2b invoice identifier | [Noble Hashes src/blake2b.ts](https://github.com/paulmillr/noble-hashes/blob/1794b87cc253e349a911a11faf4d44ac1c030320/src/blake2b.ts), MIT |
| Browser adapters | [Vite Node polyfills src](https://github.com/davidmyersdev/vite-plugin-node-polyfills/tree/6df518bfada57a7c4d96667321e0d05ffafdf85f/src), MIT |
| Yaci private ledger | [Yaci DevKit v0.12.0](https://github.com/bloxbean/yaci-devkit/tree/092380cb5c027f4f7473c72b99cb7f4fc5744b66), MIT for the launcher. Each runtime binary has its own upstream license. |

## Hosted UI, tooling and verification

| Use | Upstream path, commit and license |
| --- | --- |
| Aiken compiler | [crates/aiken, v1.1.24 source](https://github.com/aiken-lang/aiken/tree/bacbeb35fbc9f1db93cd2e1e93fb1d93053acb4a/crates/aiken), Apache-2.0. The installed binary comes from the official v1.1.24 release. |
| Production and local frontend build | [Vite packages/vite](https://github.com/vitejs/vite/tree/076ba3b6a225b8cb878c1cd0a222674b6e5ef87d/packages/vite), MIT |
| Off-chain tests | [Vitest packages/vitest](https://github.com/vitest-dev/vitest/tree/6eaad039603a4de39fddd1cf5f727391efe9974e/packages/vitest), MIT |
| TypeScript compiler | [TypeScript src](https://github.com/microsoft/TypeScript/tree/c63de15a992d37f0d6cec03ac7631872838602cb/src), Apache-2.0 |
| Environment loader | [dotenv lib/main.js](https://github.com/motdotla/dotenv/blob/c9e59a089d94642eea29a43f2ee1986a5afb99c6/lib/main.js), BSD-2-Clause |
| Browser verification | [Playwright packages/playwright](https://github.com/microsoft/playwright/tree/adce3c22c64cc9d44cc8f45cc92b543e3e4bf385/packages/playwright), Apache-2.0 |
| Secret-report scanner | [Gitleaks scan sources](https://github.com/gitleaks/gitleaks/tree/83d9cd684c87d95d656c1458ef04895a7f1cbd8e), MIT |
| Hosted wallet and transaction tools | `off-chain/web/judge-session.ts` and `off-chain/src/host-faucet.mjs` use the pinned MeshJS wallet, provider and builder listed above. |
| Hosted services | Vercel serves the frontend and functions. Demeter provides the Blockfrost-compatible Preprod API. The optional faucet calls the Upstash Redis HTTP API for counters. These are hosted services and their API client requests are authored in this repository. |

The npm dependency graph and package versions are recorded in `off-chain/package-lock.json`. Third-party license notices ship in the package distributions.

## Settings snapshot extension

`receivable_snapshot_pool` derives from InvoiceFlow's own pool validator; its new loan field records the authenticated `credit.Parameters` used at draw. The versioned types, SDK encoding/decoding, replay and independent receipt verifier are new application work. Settings mint/propose/apply validators and encoders remain pinned ContractsLibrary v0.2.0, Apache-2.0. [Source inventory and hashes](evidence/library-extension/source-audit.json) · [Call sites](RUBRIC_MAP.md#settings-snapshot-extension-call-site-map).

DAO proposal, stake, vote, effects and vesting source were read for feasibility only. No DAO or vesting implementation is incorporated or claimed. The [bounded DAO specification](spec/contracts-library-extension.md) is unbuilt roadmap. Upstream feedback remains [unposted drafts](docs/upstream-issue-drafts.md).
