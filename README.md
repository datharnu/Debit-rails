# InvoiceFlow

InvoiceFlow lets an approved buyer sign a payable and a supplier draw working capital against it. Lenders provide one test currency to the buyer’s pool. The supplier receives the advance less a disclosed recourse holdback. At settlement, anyone can check where the money went. The customer hypothesis is a distributor, its repeat suppliers and a financing partner. Proposed revenue is an origination fee plus a share of financing income. [Business example](BUSINESS.md)

**Unaudited testnet prototype.** The four pooled credit scenarios have run on a private Cardano devnet with valueless TEST_USD. The public Demeter Preprod deployment, script addresses, policy IDs and transaction receipts are unverified. [Evidence and reproduction](JUDGES.md)

## Run

Install Node 22, Aiken v1.1.24, just and Yaci DevKit 0.12.0. The aggregate check builds the validators and SDK, then starts a local ledger and exercises the actual transactions.

```sh
just verify
```

Run `just frontend` for the wallet interface. Configure the test-only provider and public deployment using [.env.example](.env.example). The buyer accepts invoice terms and repays. The supplier confirms the quoted advance and recourse holdback. Lenders deposit funds and redeem pool shares once the active invoice settles. [Demo script](DEMO.md)

## How the money moves

```mermaid
flowchart LR
  B[Buyer signature] --> I[Accepted invoice NFT]
  L[Lender deposits] --> P[Buyer pool]
  S[Delayed Settings] --> P
  I --> D[Atomic draw]
  P --> D
  D --> A[Supplier cash advance]
  D --> E[Recourse in escrow]
  R[Buyer payment] --> E
  E --> W[Settlement]
  V[Prefunded reserve] --> W
  W --> P
  W --> F[Protocol fee]
  W --> U[Supplier residual]
```

Cardano lets the draw spend the unique accepted invoice and authenticated pool output in one transaction. Settlement records lender cash and the remaining reserve in the pool datum. Distinct inline payout tags identify cash paid to the supplier and fee recipient. The marker prevents repeated funding of the same canonical payable **inside this registry on Cardano**. Assignments elsewhere and delivery of goods require off-chain checks. [Protocol](spec/invoiceflow.md) · [Security tests](SECURITY.md)

The first commit is the unmodified cardano-init scaffold. ContractsLibrary supplies Settings, delayed proposal and apply, credential authorization and stake-script registration. MeshJS builds transactions. Yaci runs the integration ledger. Demeter is the configured Preprod provider. [Code and licenses](PROVENANCE.md) · [Tool friction](FRICTION.md) · [Judging criteria](RUBRIC_MAP.md)

The [CI definition](.github/check.yml) runs the strict gate and bundles the browser app. Automatic push runs are pending GitHub workflow authorization. The completed local run is recorded in [JUDGES.md](JUDGES.md).
