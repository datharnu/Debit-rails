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

## Further milestones

Pool funding, competing quotes, test stablecoin, repayment and default settlement,
tranches, dispute resolutions and replay scenarios are tracked in LIMITS.md.
