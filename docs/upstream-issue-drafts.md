# Upstream issue drafts — not posted

These drafts describe recorded development observations. Reproduction steps are proposed for upstream confirmation; they have not been rerun against upstream HEAD. Do not include wallet seeds or provider keys in an issue.

## 1. cardano-init: align ContractsLibrary Aiken and MeshJS pins

Target: `input-output-hk/cardano-init`. Baseline: v0.6.1, commit `d2f47310b528a7e3818a5527cd1198009b8ad359`, `templates/`. Generated scaffold: InvoiceFlow commit `095eeca88e836b6d715dae9d7ade4d32de0126f4`.

Reproduction:
1. Generate a new project with cardano-init v0.6.1, selecting Aiken, MeshJS, Yaci DevKit and ContractsLibrary.
2. Compare `on-chain/aiken.toml` with `off-chain/package.json`.
3. Inspect the generated Settings integration before upgrading either dependency.

Observed: the recorded scaffold paired ContractsLibrary Aiken 0.1.0 with MeshJS 0.2.0. Expected: compatible pins selected and tested together, or an explicit compatibility declaration. This is a version-alignment report; no exploit or inevitable runtime failure is claimed.

Workaround: pin both to 0.2.0 and rerun Settings and application ledger tests. Suggested upstream validation: generate the full combination in CI and assert the intended compatibility pair, then exercise launch/propose/apply.

## 2. cardano-init: cold Yaci downloads consume the fixed readiness budget

Target: `input-output-hk/cardano-init`, commit `d2f47310b528a7e3818a5527cd1198009b8ad359`, `templates/yaci/devnet/scripts/devnet-test.sh`. The template announces a 150-second readiness wait and sets `Date.now() + 150000`. Recorded environment: macOS, Node 22.23.4, Aiken 1.1.24, native Yaci DevKit 0.12.0.

Reproduction:
1. On a machine or disposable user account without cached Yaci runtime binaries, generate the Aiken/MeshJS/Yaci project with ContractsLibrary.
2. Install dependencies and run `just test` from a short filesystem path.
3. Capture the runtime download progress and readiness timeout in the devnet log.
4. Prefetch the binaries and repeat, distinguishing startup readiness from subsequent Settings test waits.

Observed during development: the fixed 150-second readiness deadline expired while downloading binaries. Expected: a configurable cold-start budget and diagnostics distinguishing downloads from node/indexer readiness. Network speed affects reproduction; a warm machine may not fail.

Workaround: prefetch binaries and allow up to ten minutes for readiness in this entry. A separate warm retry encountered a macOS Unix socket path-length error; using a short runtime path resolved that distinct issue. Suggested upstream change: expose the startup deadline as configuration and document both the cache and socket-path constraints.

## 3. ContractsLibrary: document or calculate minimum ADA for application Settings datums

Target: `input-output-hk/contracts-library`, commit `34747a100eb1be1c0477eec2ff09c2e76b9c614e`, `offchain/meshjs/lib/src/settings/settings.ts`, MeshJS package v0.2.0.

Reproduction:
1. Use InvoiceFlow's `off-chain/src/settings.ts` to launch credit Settings with the SDK default of 1,500,000 lovelace.
2. Use `off-chain/src/credit-settings.ts` and `pricingData` from `off-chain/src/liquidity.ts` to build a proposal containing both current and proposed credit parameters.
3. Evaluate the proposed transaction against the target network protocol parameters, recording the computed minimum ADA without signing or submitting.
4. Rebuild with 4,000,000 lovelace in the Settings output, changing no datum fields.

Observed during development: the larger proposal output required 1,784,340 lovelace, above the 1,500,000 default. This amount depends on datum size and protocol parameters; it is not a universal minimum. Expected: automatic sizing, a preflight error stating the required amount, or prominent guidance to supply sufficient minimum ADA for future proposals.

Workaround: launch these credit Settings with 4,000,000 test lovelace and preserve that coin in the authenticated continuation. Suggested regression: test a larger current-plus-proposed datum with the default and with an explicitly sufficient amount; verify value preservation on apply.
