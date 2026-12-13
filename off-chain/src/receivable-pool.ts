import { authorizationParts } from "@contracts-library/meshjs";
import { blake2b } from "@noble/hashes/blake2b";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import {
  applyParamsToScript,
  builtinByteString,
  deserializeDatum,
  mConStr,
  mConStr0,
  mConStr1,
  mint,
  output,
  outputReference,
  referenceInput,
  resolvePaymentKeyHash,
  resolveScriptHash,
  spend,
  stringToHex,
  TxBuilder,
  validity,
  networkConfig,
} from "@meshsdk/core";
import type {
  ConStr,
  Data,
  NetworkInput,
  PlutusScriptInput,
  TxWallet,
  UTxO,
  PartEntry,
} from "@meshsdk/core";
import {
  bundledBlueprint,
  findSettingsUtxo,
  findValidator,
  LANGUAGE_VERSION,
} from "./contract.js";
import type { GiftCardProvider, SeedUtxo, SettingsRef } from "./contract.js";
import {
  authorityScript,
  decodePricingRecord,
  pricingData,
} from "./liquidity.js";
import { price, type Pricing } from "./economics.js";
import {
  addClaim,
  settleReceivable,
  type FinancingClaim,
} from "./receivable-v2.js";
import { ReceivableContract } from "./receivable-contract.js";

export type MarketPoolDeployment = {
  seed: SeedUtxo;
  administrator: string;
  currency: string;
  currencyName: string;
  settings: SettingsRef;
  book: string;
  arbiter: string;
};
export type MarketPoolState = {
  available: bigint;
  shares: bigint;
  positions: { key: string; shares: bigint }[];
  loan: {
    invoice: string;
    claim: FinancingClaim;
    appliedParameters?: Pricing;
  } | null;
  frozen: boolean;
};
type Raw = {
  constructor: number;
  fields: Raw[];
  int: bigint;
  bytes: string;
  list: Raw[];
};
const marker = stringToHex("POOL");
const claimData = (c: FinancingClaim) =>
  mConStr0([c.id, c.lender, c.principal, c.lenderDue, c.feeDue, c.recourse]);
const decodeClaim = (c: Raw): FinancingClaim => ({
  id: c.fields[0].bytes,
  lender: c.fields[1].bytes,
  principal: BigInt(c.fields[2].int),
  lenderDue: BigInt(c.fields[3].int),
  feeDue: BigInt(c.fields[4].int),
  recourse: BigInt(c.fields[5].int),
});
const coin = (u: UTxO) =>
  BigInt(u.output.amount.find((a) => a.unit === "lovelace")!.quantity);
const claimId = (pool: string, invoice: string) =>
  bytesToHex(blake2b(hexToBytes(pool + invoice), { dkLen: 32 }));
export class ReceivablePool {
  readonly script: { code: string; version: typeof LANGUAGE_VERSION };
  readonly policy: string;
  readonly address: string;
  readonly currency: string;
  readonly builder: TxBuilder;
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
    readonly deployment: MarketPoolDeployment,
    readonly provider: GiftCardProvider,
    network: NetworkInput,
    readonly validator:
      | "receivable_pool.mint"
      | "receivable_snapshot_pool.mint" = "receivable_pool.mint",
  ) {
    if (networkConfig(network).networkId !== 0)
      throw new Error("Market pool requires a test network.");
    if (!bundledBlueprint) throw new Error("Build the blueprint first.");
    const d = deployment;
    this.script = {
      code: applyParamsToScript(
        findValidator(bundledBlueprint, validator),
        [
          outputReference(d.seed.txHash, d.seed.outputIndex),
          ...[
            d.administrator,
            d.currency,
            d.currencyName,
            d.settings.policyId,
            d.settings.tokenName,
            d.book,
            d.arbiter,
          ].map(builtinByteString),
        ],
        "JSON",
      ),
      version: LANGUAGE_VERSION,
    };
    this.builder = new TxBuilder({ provider, network });
    this.policy = resolveScriptHash(this.script.code, LANGUAGE_VERSION);
    this.address = this.builder.scriptAddress(this.script);
    this.currency = d.currency + d.currencyName;
  }
  async read() {
    const rows = await this.provider.fetchAddressUTxOs(
      this.address,
      this.policy + marker,
    );
    const found = rows.filter((u) =>
      u.output.amount.some(
        (a) => a.unit === this.policy + marker && a.quantity === "1",
      ),
    );
    if (found.length !== 1)
      throw new Error("Expected one authenticated pool output.");
    return { utxo: found[0], state: this.decode(found[0]) };
  }
  decode(u: UTxO): MarketPoolState {
    const raw = deserializeDatum<Raw>(u.output.plutusData!);
    if (Number(raw.constructor) !== 0)
      throw new Error("Invalid market pool state.");
    const [available, shares, positions, loan, frozen] = raw.fields;
    const l = Number(loan.constructor) === 0 ? loan.fields[0].fields : null;
    return {
      available: BigInt(available.int),
      shares: BigInt(shares.int),
      positions: positions.list.map((p) => ({
        key: p.fields[0].bytes,
        shares: BigInt(p.fields[1].int),
      })),
      loan: l
        ? {
            invoice: l[0].bytes,
            claim: decodeClaim(l[1]),
            ...(this.validator === "receivable_snapshot_pool.mint"
              ? {
                  appliedParameters: decodePricingRecord({
                    constructor: 0,
                    fields: [l[2]],
                  } as unknown as ConStr),
                }
              : {}),
          }
        : null,
      frozen: Number(frozen.constructor) === 1,
    };
  }
  private put(s: MarketPoolState, ada: bigint) {
    const value: Record<string, bigint> = {
      lovelace: ada,
      [this.policy + marker]: 1n,
    };
    if (s.available) value[this.currency] = s.available;
    const loan = s.loan
      ? mConStr0([
          mConStr0([
            s.loan.invoice,
            claimData(s.loan.claim),
            ...(this.validator === "receivable_snapshot_pool.mint"
              ? [
                  (
                    pricingData(s.loan.appliedParameters!) as {
                      alternative: number;
                      fields: Data[];
                    }
                  ).fields[0],
                ]
              : []),
          ]),
        ])
      : mConStr1([]);
    return output({
      address: this.address,
      value,
      datum: {
        type: "inline",
        data: mConStr0([
          s.available,
          s.shares,
          s.positions.map((p) => mConStr0([p.key, p.shares])),
          loan,
          mConStr(s.frozen ? 1 : 0, []),
        ]),
      },
    });
  }
  private async settings() {
    const utxo = await findSettingsUtxo(
      this.provider,
      this.deployment.settings,
    );
    if (!utxo?.output.plutusData) throw new Error("Missing credit Settings.");
    return {
      utxo,
      pricing: decodePricingRecord(
        deserializeDatum<ConStr>(utxo.output.plutusData).fields[0] as ConStr,
      ),
    };
  }
  async initialize(wallet: TxWallet, seed: UTxO) {
    if (
      seed.input.txHash !== this.deployment.seed.txHash ||
      seed.input.outputIndex !== this.deployment.seed.outputIndex
    )
      throw new Error("Wrong pool seed.");
    return this.builder.build(
      [
        spend.pubKey({ utxo: seed }),
        ...authorizationParts(
          { kind: "key", hash: this.deployment.administrator },
          undefined,
        ),
        mint.plutus({
          script: this.witnessScript,
          redeemer: { data: mConStr0([]) },
          assets: { [marker]: 1n },
        }),
        this.put(
          {
            available: 0n,
            shares: 0n,
            positions: [],
            loan: null,
            frozen: false,
          },
          12000000n,
        ),
      ],
      { payer: wallet },
    );
  }
  async deposit(wallet: TxWallet, address: string, amount: bigint) {
    const { utxo, state } = await this.read();
    const { utxo: settings, pricing } = await this.settings();
    if (state.loan || state.frozen || pricing.paused || amount <= 0n)
      throw new Error("Pool unavailable for deposit.");
    const issued =
      state.shares === 0n ? amount : (amount * state.shares) / state.available;
    if (issued <= 0n) throw new Error("Deposit rounds to zero shares.");
    const key = resolvePaymentKeyHash(address);
    const positions = state.positions.map((p) => ({ ...p }));
    const position = positions.find((p) => p.key === key);
    if (position) position.shares += issued;
    else positions.push({ key, shares: issued });
    if (positions.length > 32)
      throw new Error("Lender position capacity reached.");
    return this.builder.build(
      [
        referenceInput({ utxo: settings }),
        ...authorizationParts({ kind: "key", hash: key }, undefined),
        spend.plutus({
          utxo,
          script: this.witnessScript,
          redeemer: { data: mConStr0([key, amount]) },
        }),
        this.put(
          {
            ...state,
            available: state.available + amount,
            shares: state.shares + issued,
            positions,
          },
          coin(utxo) + 200000n,
        ),
      ],
      { payer: wallet },
    );
  }
  async withdraw(wallet: TxWallet, address: string, shares: bigint) {
    const { utxo, state } = await this.read();
    const key = resolvePaymentKeyHash(address),
      position = state.positions.find((p) => p.key === key);
    if (state.loan || !position || shares <= 0n || shares > position.shares)
      throw new Error("Shares unavailable for redemption.");
    const amount = (shares * state.available) / state.shares;
    if (amount <= 0n) throw new Error("Redemption rounds to zero.");
    const positions = state.positions
      .map((p) => (p.key === key ? { ...p, shares: p.shares - shares } : p))
      .filter((p) => p.shares > 0n);
    return this.builder.build(
      [
        ...authorizationParts({ kind: "key", hash: key }, undefined),
        spend.plutus({
          utxo,
          script: this.witnessScript,
          redeemer: { data: mConStr(1, [key, shares]) },
        }),
        this.put(
          {
            ...state,
            available: state.available - amount,
            shares: state.shares - shares,
            positions,
          },
          coin(utxo),
        ),
        output({
          address,
          value: { lovelace: 2000000n, [this.currency]: amount },
          datum: {
            type: "inline",
            data: mConStr0([
              this.policy,
              utxo.input.txHash,
              3 + utxo.input.outputIndex,
            ]),
          },
        }),
      ],
      { payer: wallet },
    );
  }
  async draw(
    wallet: TxWallet,
    book: ReceivableContract,
    invoice: UTxO,
    principal: bigint,
    supplierAddress: string,
    poolInput?: UTxO,
  ) {
    if (book.policy !== this.deployment.book || book.currency !== this.currency)
      throw new Error("Pool and market mismatch.");
    const pool = poolInput ?? (await this.read()).utxo,
      state = this.decode(pool),
      s = book.decode(invoice);
    const { utxo: settings, pricing } = await this.settings();
    if (
      state.loan ||
      state.frozen ||
      s.closed ||
      s.paid ||
      resolvePaymentKeyHash(supplierAddress) !== s.terms.supplier ||
      pricing.buyer !== book.deployment.buyer
    )
      throw new Error("Pool draw unavailable.");
    const now = Number((await this.provider.get("blocks/latest")).time) * 1000;
    const quote = price(
      s.terms.face,
      principal,
      state.available,
      now,
      s.terms.due,
      pricing,
      { partial: true },
    );
    const id = book.marker(s.terms);
    const claim: FinancingClaim = {
      id: claimId(this.policy, id),
      lender: "01" + this.policy,
      principal,
      lenderDue: quote.lenderDue,
      feeDue: quote.feeDue,
      recourse: quote.recourse,
    };
    const next = addClaim(
      { face: s.terms.face, limit: s.terms.limit, claims: s.claims },
      claim,
    );
    const tx = await this.builder.build(
      [
        referenceInput({ utxo: settings }),
        await book.live(),
        validity({ from: now, until: Math.min(now + 120000, s.terms.due - 1) }),
        ...authorizationParts(
          { kind: "key", hash: s.terms.supplier },
          undefined,
        ),
        spend.plutus({
          utxo: pool,
          script: this.witnessScript,
          redeemer: { data: mConStr(2, [id, claimData(claim)]) },
        }),
        spend.plutus({
          utxo: invoice,
          script: book.witnessScript,
          redeemer: { data: mConStr(1, [claimData(claim)]) },
        }),
        this.put(
          {
            ...state,
            available: state.available - principal,
            loan: {
              invoice: id,
              claim,
              ...(this.validator === "receivable_snapshot_pool.mint"
                ? { appliedParameters: pricing }
                : {}),
            },
          },
          coin(pool) + 500000n,
        ),
        book.put({ ...s, claims: next.claims }, coin(invoice) + 500000n),
        ...book.tagged(
          claim.id,
          0,
          supplierAddress,
          principal - claim.recourse,
        ),
      ],
      { payer: wallet },
    );
    return { tx, claim };
  }
  async collect(wallet: TxWallet, book: ReceivableContract, terminal: UTxO) {
    const { utxo, state } = await this.read();
    if (!state.loan) throw new Error("Pool has no outstanding claim.");
    const s = book.decode(terminal);
    if (
      book.policy !== this.deployment.book ||
      book.marker(s.terms) !== state.loan.invoice ||
      !s.closed
    )
      throw new Error("Need the authenticated terminal invoice.");
    const result = settleReceivable(
      { face: s.terms.face, limit: s.terms.limit, claims: s.claims },
      s.paid,
      s.reserve,
    );
    const payout = result.claims.find((c) => c.id === state.loan!.claim.id);
    if (!payout) throw new Error("Pool claim missing from invoice.");
    const parts: PartEntry[] = [
      referenceInput({ utxo: terminal }),
      spend.plutus({
        utxo,
        script: this.witnessScript,
        redeemer: { data: mConStr(3, []) },
      }),
    ];
    if (payout.paid) {
      const receipts = await this.provider.fetchAddressUTxOs(this.address);
      const receipt = receipts.find((u) => {
        // Anyone can send arbitrary datums to this address. Skip unrelated outputs.
        try {
          if (!u.output.plutusData || u.output.scriptRef) return false;
          const d = deserializeDatum<Raw>(u.output.plutusData);
          return (
            Number(d.constructor) === 0 &&
            Array.isArray(d.fields) &&
            d.fields.length === 3 &&
            d.fields[0].bytes === book.policy &&
            d.fields[1].bytes === payout.id &&
            Number(d.fields[2].int) === 3 &&
            u.output.amount.every(
              (a) => a.unit === "lovelace" || a.unit === this.currency,
            ) &&
            BigInt(
              u.output.amount.find((a) => a.unit === this.currency)?.quantity ??
                "0",
            ) === payout.paid
          );
        } catch {
          return false;
        }
      });
      if (!receipt) throw new Error("Pool settlement receipt not indexed yet.");
      parts.push(
        spend.plutus({
          utxo: receipt,
          script: this.witnessScript,
          redeemer: { data: mConStr(3, []) },
        }),
      );
    }
    const available = state.available + payout.paid;
    parts.push(
      this.put(
        {
          ...state,
          available,
          loan: null,
          shares: available ? state.shares : 0n,
          positions: available ? state.positions : [],
        },
        coin(utxo),
      ),
    );
    return this.builder.build(parts, { payer: wallet });
  }
  async freeze(wallet: TxWallet, arbiterKey: string) {
    const { utxo, state } = await this.read();
    const authority = authorityScript(arbiterKey);
    if (
      resolveScriptHash(authority.code, authority.version) !==
      this.deployment.arbiter
    )
      throw new Error("Wrong freeze authority.");
    return this.builder.build(
      [
        ...authorizationParts({ kind: "key", hash: arbiterKey }, undefined),
        ...authorizationParts(
          { kind: "script", hash: this.deployment.arbiter },
          { scriptCbor: authority.code },
        ),
        spend.plutus({
          utxo,
          script: this.witnessScript,
          redeemer: { data: mConStr(4, []) },
        }),
        this.put({ ...state, frozen: true }, coin(utxo)),
      ],
      { payer: wallet },
    );
  }
  async resume(wallet: TxWallet) {
    const { utxo, state } = await this.read();
    return this.builder.build(
      [
        ...authorizationParts(
          { kind: "key", hash: this.deployment.administrator },
          undefined,
        ),
        spend.plutus({
          utxo,
          script: this.witnessScript,
          redeemer: { data: mConStr(5, []) },
        }),
        this.put({ ...state, frozen: false }, coin(utxo)),
      ],
      { payer: wallet },
    );
  }
}
