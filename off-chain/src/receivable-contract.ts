import {
  applyParamsToScript,
  builtinByteString,
  deserializeDatum,
  mConStr,
  mConStr0,
  mint,
  deserializeAddress,
  networkConfig,
  output,
  outputReference,
  referenceInput,
  resolvePaymentKeyHash,
  resolveScriptHash,
  spend,
  TxBuilder,
  validity,
} from "@meshsdk/core";
import type {
  NetworkInput,
  TxWallet,
  UTxO,
  PartEntry,
  PlutusScriptInput,
} from "@meshsdk/core";
import { authorizationParts } from "@contracts-library/meshjs";
import {
  bundledBlueprint,
  findSettingsUtxo,
  findValidator,
  LANGUAGE_VERSION,
} from "./contract.js";
import type { GiftCardProvider, SeedUtxo, SettingsRef } from "./contract.js";
import { invoiceMarker } from "./invoice.js";
import {
  addClaim,
  settleReceivable,
  type FinancingClaim,
} from "./receivable-v2.js";
export type TermsV2 = {
  supplier: string;
  digest: string;
  face: bigint;
  limit: bigint;
  due: number;
};
export type StateV2 = {
  terms: TermsV2;
  claims: FinancingClaim[];
  paid: bigint;
  reserve: bigint;
  closed: boolean;
};
export type DeploymentV2 = {
  seed: SeedUtxo;
  buyer: string;
  currency: string;
  currencyName: string;
  treasury: string;
  settings: SettingsRef;
};
type Raw = {
  constructor: number;
  fields: Raw[];
  int: bigint;
  bytes: string;
  list: Raw[];
};
const coin = (u: UTxO) =>
  BigInt(u.output.amount.find((a) => a.unit === "lovelace")!.quantity);
const termsData = (t: TermsV2) =>
  mConStr0([t.supplier, t.digest, t.face, t.limit, t.due]);
const claimData = (c: FinancingClaim) =>
  mConStr0([c.id, c.lender, c.principal, c.lenderDue, c.feeDue, c.recourse]);
export const stateData = (s: StateV2) =>
  mConStr(1, [
    termsData(s.terms),
    s.claims.map(claimData),
    s.paid,
    s.reserve,
    mConStr(s.closed ? 1 : 0, []),
  ]);
export class ReceivableContract {
  readonly script: { code: string; version: typeof LANGUAGE_VERSION };
  readonly builder: TxBuilder;
  readonly policy: string;
  readonly address: string;
  readonly currency: string;
  reference?: SeedUtxo;
  get witnessScript(): PlutusScriptInput {
    return this.reference
      ? {
          reference: this.reference,
          scriptHash: this.policy,
          version: LANGUAGE_VERSION,
        }
      : this.script;
  }
  constructor(
    readonly deployment: DeploymentV2,
    readonly provider: GiftCardProvider,
    network: NetworkInput,
    readonly validator:
      | "receivable.mint"
      | "receivable_market.mint"
      | "receivable_recovery.mint" = "receivable.mint",
  ) {
    if (networkConfig(network).networkId !== 0)
      throw new Error("Receivable v2 requires a test network.");
    if (!bundledBlueprint) throw new Error("Build the blueprint first.");
    this.builder = new TxBuilder({ provider, network });
    const d = deployment;
    this.script = {
      code: applyParamsToScript(
        findValidator(bundledBlueprint, validator),
        [
          outputReference(d.seed.txHash, d.seed.outputIndex),
          ...[
            d.buyer,
            d.currency,
            d.currencyName,
            d.treasury,
            d.settings.policyId,
            d.settings.tokenName,
          ].map(builtinByteString),
        ],
        "JSON",
      ),
      version: LANGUAGE_VERSION,
    };
    this.policy = resolveScriptHash(this.script.code, LANGUAGE_VERSION);
    this.address = this.builder.scriptAddress(this.script);
    this.currency = d.currency + d.currencyName;
  }
  marker(t: TermsV2) {
    return invoiceMarker({
      buyer: this.deployment.buyer,
      payableDigest: t.digest,
    });
  }
  async find(marker = "") {
    const rows = await this.provider.fetchAddressUTxOs(
      this.address,
      this.policy + marker,
    );
    const matches = rows.filter((u) =>
      u.output.amount.some(
        (a) => a.unit === this.policy + marker && a.quantity === "1",
      ),
    );
    if (matches.length !== 1)
      throw new Error("Expected exactly one receivable state.");
    return matches[0];
  }
  decode(u: UTxO): StateV2 {
    const raw = deserializeDatum<Raw>(u.output.plutusData!);
    if (Number(raw.constructor) !== 1)
      throw new Error("Expected invoice datum.");
    const [t, claims, paid, reserve, closed] = raw.fields;
    return {
      terms: {
        supplier: t.fields[0].bytes,
        digest: t.fields[1].bytes,
        face: BigInt(t.fields[2].int),
        limit: BigInt(t.fields[3].int),
        due: Number(t.fields[4].int),
      },
      claims: claims.list.map((c) => ({
        id: c.fields[0].bytes,
        lender: c.fields[1].bytes,
        principal: BigInt(c.fields[2].int),
        lenderDue: BigInt(c.fields[3].int),
        feeDue: BigInt(c.fields[4].int),
        recourse: BigInt(c.fields[5].int),
      })),
      paid: BigInt(paid.int),
      reserve: BigInt(reserve.int),
      closed: Number(closed.constructor) === 1,
    };
  }
  put(s: StateV2, ada: bigint) {
    const cash = s.closed
      ? 0n
      : s.paid + s.reserve + s.claims.reduce((sum, c) => sum + c.recourse, 0n);
    const value: Record<string, bigint> = {
      lovelace: ada,
      [this.policy + this.marker(s.terms)]: 1n,
    };
    if (cash) value[this.currency] = cash;
    return output({
      address: this.address,
      value,
      datum: { type: "inline", data: stateData(s) },
    });
  }
  tagged(
    id: string,
    role: number,
    address: string,
    amount: bigint,
  ): PartEntry[] {
    return amount
      ? [
          output({
            address,
            value: { lovelace: 2_000_000n, [this.currency]: amount },
            datum: { type: "inline", data: mConStr0([this.policy, id, role]) },
          }),
        ]
      : [];
  }
  async live() {
    const settings = await findSettingsUtxo(
      this.provider,
      this.deployment.settings,
    );
    if (!settings) throw new Error("Missing authenticated Settings.");
    return referenceInput({ utxo: settings });
  }
  async initialize(wallet: TxWallet, seed: UTxO) {
    if (
      seed.input.txHash !== this.deployment.seed.txHash ||
      seed.input.outputIndex !== this.deployment.seed.outputIndex
    )
      throw new Error("Wrong seed.");
    return this.builder.build(
      [
        spend.pubKey({ utxo: seed }),
        ...authorizationParts(
          { kind: "key", hash: this.deployment.buyer },
          undefined,
        ),
        mint.plutus({
          script: this.witnessScript,
          redeemer: { data: mConStr0([]) },
          assets: { "": 1n },
        }),
        output({
          address: this.address,
          value: { lovelace: 8_000_000n, [this.policy]: 1n },
          datum: { type: "inline", data: mConStr0([[]]) },
        }),
      ],
      { payer: wallet },
    );
  }
  async accept(wallet: TxWallet, terms: TermsV2) {
    const registry = await this.find();
    const raw = deserializeDatum<Raw>(registry.output.plutusData!);
    const used = raw.fields[0].list.map((item) => item.bytes);
    const id = this.marker(terms);
    if (used.includes(id)) throw new Error("Invoice already registered.");
    const now = Number((await this.provider.get("blocks/latest")).time) * 1000;
    return this.builder.build(
      [
        await this.live(),
        validity({ from: now, until: Math.min(now + 120000, terms.due - 1) }),
        ...authorizationParts(
          { kind: "key", hash: this.deployment.buyer },
          undefined,
        ),
        spend.plutus({
          utxo: registry,
          script: this.witnessScript,
          redeemer: { data: mConStr0([termsData(terms)]) },
        }),
        mint.plutus({
          script: this.witnessScript,
          redeemer: { data: mConStr0([]) },
          assets: { [id]: 1n },
        }),
        output({
          address: this.address,
          value: { lovelace: coin(registry) + 200_000n, [this.policy]: 1n },
          datum: { type: "inline", data: mConStr0([[id, ...used]]) },
        }),
        this.put(
          { terms, claims: [], paid: 0n, reserve: 0n, closed: false },
          12_000_000n,
        ),
      ],
      { payer: wallet },
    );
  }
  async draw(
    wallet: TxWallet,
    invoice: UTxO,
    claim: FinancingClaim,
    supplierAddress: string,
  ) {
    const s = this.decode(invoice);
    if (
      s.closed ||
      s.paid ||
      resolvePaymentKeyHash(supplierAddress) !== s.terms.supplier
    )
      throw new Error("Invoice unavailable for draw.");
    const next = addClaim(
      { face: s.terms.face, limit: s.terms.limit, claims: s.claims },
      claim,
    );
    const now = Number((await this.provider.get("blocks/latest")).time) * 1000;
    return this.builder.build(
      [
        await this.live(),
        validity({ from: now, until: Math.min(now + 120000, s.terms.due - 1) }),
        ...authorizationParts(
          { kind: "key", hash: s.terms.supplier },
          undefined,
        ),
        ...authorizationParts({ kind: "key", hash: claim.lender }, undefined),
        spend.plutus({
          utxo: invoice,
          script: this.witnessScript,
          redeemer: { data: mConStr(1, [claimData(claim)]) },
        }),
        this.put({ ...s, claims: next.claims }, coin(invoice) + 500_000n),
        ...this.tagged(
          claim.id,
          0,
          supplierAddress,
          claim.principal - claim.recourse,
        ),
      ],
      { payer: wallet },
    );
  }
  async payment(
    wallet: TxWallet,
    invoice: UTxO,
    amount: bigint,
    reserve = false,
  ) {
    const s = this.decode(invoice);
    if (
      s.closed ||
      amount <= 0n ||
      (!reserve && s.paid + amount > s.terms.face)
    )
      throw new Error("Invalid payment.");
    return this.builder.build(
      [
        spend.plutus({
          utxo: invoice,
          script: this.witnessScript,
          redeemer: { data: mConStr(reserve ? 3 : 2, [amount]) },
        }),
        this.put(
          {
            ...s,
            paid: s.paid + (reserve ? 0n : amount),
            reserve: s.reserve + (reserve ? amount : 0n),
          },
          coin(invoice),
        ),
      ],
      { payer: wallet },
    );
  }
  async expire(wallet: TxWallet, invoice: UTxO, buyerAddress: string) {
    if (this.validator !== "receivable_recovery.mint")
      throw new Error("This deployed version has no expiry refund.");
    const s = this.decode(invoice);
    const now = Number((await this.provider.get("blocks/latest")).time) * 1000;
    if (s.closed || s.claims.length || s.paid || now <= s.terms.due)
      throw new Error("Only expired unfunded invoices can be refunded.");
    if (resolvePaymentKeyHash(buyerAddress) !== this.deployment.buyer)
      throw new Error("Reserve refund must go to the buyer.");
    return this.builder.build(
      [
        validity({ from: s.terms.due + 1000 }),
        spend.plutus({
          utxo: invoice,
          script: this.witnessScript,
          redeemer: { data: mConStr(5, []) },
        }),
        this.put({ ...s, closed: true }, coin(invoice)),
        ...this.tagged(this.marker(s.terms), 4, buyerAddress, s.reserve),
      ],
      { payer: wallet },
    );
  }
  async close(
    wallet: TxWallet,
    invoice: UTxO,
    addresses: Record<string, string>,
  ) {
    const s = this.decode(invoice);
    if (s.closed) throw new Error("Already settled.");
    const out = settleReceivable(
      { face: s.terms.face, limit: s.terms.limit, claims: s.claims },
      s.paid,
      s.reserve,
    );
    const recipient = (key: string) => {
      const address = addresses[key];
      if (
        !address ||
        (key.length === 58 && key.startsWith("01")
          ? deserializeAddress(address).scriptHash !== key.slice(2)
          : resolvePaymentKeyHash(address) !== key)
      )
        throw new Error("Missing payout address.");
      return address;
    };
    const parts: PartEntry[] = out.claims.flatMap((c) =>
      this.tagged(c.id, 3, recipient(c.lender), c.paid),
    );
    const id = this.marker(s.terms);
    parts.push(
      ...this.tagged(id, 1, recipient(s.terms.supplier), out.supplier),
      ...this.tagged(id, 2, recipient(this.deployment.treasury), out.fee),
      ...this.tagged(id, 4, recipient(this.deployment.buyer), out.reserve),
    );
    if (s.paid !== s.terms.face)
      parts.push(validity({ from: s.terms.due + 1000 }));
    return this.builder.build(
      [
        spend.plutus({
          utxo: invoice,
          script: this.witnessScript,
          redeemer: { data: mConStr(4, []) },
        }),
        this.put({ ...s, closed: true }, coin(invoice)),
        ...parts,
      ],
      { payer: wallet },
    );
  }
}
