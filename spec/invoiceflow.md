# InvoiceFlow protocol

An approved buyer signs an exact set of payable terms. The record commits to a
digest of a stable payable identifier. InvoiceFlow verifies control of that
buyer's allowlisted Cardano key. Commercial acceptance, delivery, and assignment
are off-chain matters.

## M1 on-chain state and transitions

Each deployment binds a one-shot seed, one buyer key, one administrator key and
an authentic ContractsLibrary Settings NFT. Its policy is the hash of the
parameterised multipurpose script. Its address is the enterprise script address
for that hash. The empty-name registry NFT is minted once by spending the seed.
It always stays in a single inline-datum registry UTxO.

- **Initialize.** The administrator spends the seed and mints only the registry
  NFT into the script's empty registry.
- **Accept.** Consume the registry, read the live Settings reference, and
  require the allowed buyer's signature. The signed transaction fixes the
  buyer, supplier and financier payment key hashes, invoice digest, face amount,
  advance and due date. The validity interval must be bounded before the due
  date. Append the canonical marker and mint exactly one matching 32-byte NFT.
  The marker is Blake2b-256 of the fixed-length buyer key hash and payable
  digest. The registry is capped at 64 entries and retains every identifier.
- **Fund.** Before the due date, the named financier signs an advance in
  lovelace. The supplier's payment credential must gain at least the agreed
  advance across transaction inputs and outputs. Spend the accepted invoice,
  retain the same NFT and terms at the script, and set its state to Funded.
  Read the same live Settings deployment. Each transaction consumes at most
  one InvoiceFlow script input. Registry and invoice state outputs accept only
  their own NFT plus ADA. Minting or burning a marker during funding is invalid.

A funded invoice cannot be funded again. The registry serializes acceptance,
while each accepted invoice has its own independently spendable output.
The uniqueness guarantee is scoped to this InvoiceFlow deployment on Cardano.
The registry approximates neither external assignment checks nor proof of delivery.
Use a fixed buyer namespace and a digest of its stable accounts-payable ID,
not a digest that changes when the PDF is reissued.

## Pooled credit

The buyer signs the pool policy as financier. This binds the invoice to the pool's settlement currency, credit Settings identity, arbiter, registry and fee recipient through its script parameters. Gross principal and face are signed in the pool currency. The supplier signs the actual draw transaction, including the rate, take-home cash and recourse. Each buyer pool has one live credit slot, up to 32 lender positions, one pool NFT and a separate book Settings reference during draw.

1. Issue TEST_USD under an issuer-signed one-shot policy. Register the freeze authority with a deposit-bearing certificate. Launch typed Settings with a positive apply delay. Credit Settings stores a nested parameter record in its single outer field. Proposal and apply are separate transactions. The initial and updated caps are visible in the replay.
2. Initialize a seed-bound pool. Voluntary reserve contributions create no shares. Deposit into idle lender capital for shares at current NAV rounded down. A withdrawal burns the caller’s own shares at NAV rounded down. One lender receives any final redemption remainder. Freeze or a configured pause disables deposits and draws.
3. Spend the accepted invoice and buyer pool atomically. The book checks the pool marker and Draw redeemer. The pool checks the book marker, accepted datum, supplier signature, buyer tier, exposure cap and available funds. Draw is all-or-nothing. Supplier recourse is withheld into escrow out of the gross advance in the same transaction.
4. Anyone can pay a positive amount into escrow up to face. Full repayment permits immediate close. A partial payment or zero payment may close only after the lower validity bound passes maturity. Underpayment remains in escrow until that point. An invoice records funding at its own address; the active loan, repayments and close are tracked by the pool.
5. Settlement credits lenders inside the pool, pays the tagged fee and supplier residual, and preserves unspent reserve. Returning lenders can now redeem their shares. The supplier receives unused recourse and post-fee residual. Loss order is supplier recourse, protocol reserve, then lenders. A freeze does not block pay or close.

**Rounding.** In an idle shard, utilization after the proposed draw is floor(principal × 10,000 / available lender cash). Reserve and escrow are excluded. Annual basis points are base plus the two separately floored linear segments around the configured optimum. The tier advance rounds down. Billable days are started UTC-length 24-hour intervals, rounded up, between the finite lower draw bound and maturity. Bound width is at most 120 seconds and the maximum term is 365 billable days. Gross financing income is floor(principal × annual basis points × days / 3,650,000). Origination and the protocol share of that income round down. The lender receives the remaining income. Supplier recourse rounds up to a whole raw token unit. A loan whose fees and lender claim exceed face is rejected.

**Conservation.** At close, lender credit + protocol fee + supplier payout + reserve remaining = escrowed repayment + supplier recourse + reserve before close. Existing idle lender cash is untouched. Fee collection follows the lender claim. The reserve is prefunded and reused only to cover shortfall.

**Contention.** Sharding is by buyer pool. Each registry serializes acceptance and each pool serializes its own actions. The harness waits for indexer confirmation and re-reads the canonical reference before each action. A stale signed transaction requires a fresh quote and signature. These deliberately bounded fixtures do not measure throughput.
