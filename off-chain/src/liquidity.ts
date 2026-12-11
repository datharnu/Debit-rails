import {
  authorizationParts,
  registerWithdrawalScript,
} from "@contracts-library/meshjs";
import {
  applyParamsToScript,
  builtinByteString,
  deserializeDatum,
  mConStr0,
  mConStr1,
  mConStr,
  mConStr2,
  validity,
  mint,
  networkConfig,
  output,
  outputReference,
  referenceInput,
  resolvePaymentKeyHash,
  resolveScriptHash,
  spend,
  stringToHex,
  TxBuilder,
} from "@meshsdk/core";
import type {
  BuiltTx,
  ConStr,
  Data,
  PartEntry,
  NetworkInput,
  TxWallet,
  UTxO,
} from "@meshsdk/core";
import {
  bundledBlueprint,
  findSettingsUtxo,
  findValidator,
  LANGUAGE_VERSION,
} from "./contract.js";
import type { GiftCardProvider, SeedUtxo, SettingsRef } from "./contract.js";

import {
  InvoiceBook,
  invoiceMarker,
  termsDatum,
  type InvoiceTerms,
} from "./invoice.js";
import { price, settlement, type Pricing, type Quote } from "./economics.js";

const poolMarker = stringToHex("POOL");
const tokenName = stringToHex("TEST_USD");
const tokenSupply = 1_000_000_000_000n;
const lockedAda = 10_000_000n;

type Position = { key: string; shares: bigint };

export type LiquidityDeployment = {
  administrator: string;
  seed: SeedUtxo;
  currencyPolicy: string;
  currencyName: string;
  settings: SettingsRef;
  book: string;
  arbiter: string;
  treasury: string;
};

function checkNetwork(network: NetworkInput) {
  if (networkConfig(network).networkId !== 0)
    throw new Error("Use a test network.");
}

function scriptFor(title: string, seed: SeedUtxo, parameters: string[]) {
  if (!bundledBlueprint)
    throw new Error("Run just build to generate the liquidity blueprint.");
  const code = applyParamsToScript(
    findValidator(bundledBlueprint, title),
    [
      outputReference(seed.txHash, seed.outputIndex),
      ...parameters.map((parameter) => builtinByteString(parameter)),
    ],
    "JSON",
  );
  return { code, version: LANGUAGE_VERSION };
}

function assertSeed(utxo: UTxO, seed: SeedUtxo) {
  if (
    utxo.input.txHash !== seed.txHash ||
    utxo.input.outputIndex !== seed.outputIndex
  ) {
    throw new Error("The UTxO does not match the configured seed.");
  }
}

export type Loan = {
  marker: string;
  terms: InvoiceTerms;
  quote: Quote;
  repaid: bigint;
};
export type Shares = {
  available: bigint;
  total: bigint;
  positions: Position[];
  reserve: bigint;
  loan: Loan | null;
  frozen: boolean;
};
type Raw = {
  fields: Raw[];
  constructor: bigint | number;
  int: bigint;
  bytes: string;
  list: Raw[];
};
const flag = (v: boolean) => (v ? mConStr1([]) : mConStr0([]));
const n = (r: Raw) => BigInt(r.int);

function loanDatum(l: Loan) {
  const q = l.quote;
  return mConStr0([
    l.marker,
    termsDatum(l.terms),
    mConStr0([q.principal, q.recourse, q.lenderDue, q.feeDue, q.rate]),
    l.repaid,
  ]);
}
function datum(s: Shares) {
  return mConStr0([
    s.available,
    s.total,
    s.positions.map((p) => mConStr0([p.key, p.shares])),
    s.reserve,
    s.loan ? mConStr0([loanDatum(s.loan)]) : mConStr1([]),
    flag(s.frozen),
  ]);
}
function decodeState(u: UTxO): Shares {
  if (!u.output.plutusData) throw new Error("Missing pool inline datum.");
  const [cash, shares, positions, reserve, option, frozen] =
    deserializeDatum<Raw>(u.output.plutusData).fields;
  let loan: Loan | null = null;
  if (Number(option.constructor) === 0) {
    const [id, terms, quote, paid] = option.fields[0].fields;
    const [b, s, f, d, face, adv, time] = terms.fields;
    const [principal, recourse, lenderDue, feeDue, rate] = quote.fields.map(n);
    loan = {
      marker: id.bytes,
      terms: {
        buyer: b.bytes,
        supplier: s.bytes,
        financier: f.bytes,
        payableDigest: d.bytes,
        face: n(face),
        advance: n(adv),
        dueAt: Number(time.int),
      },
      quote: { principal, recourse, lenderDue, feeDue, rate },
      repaid: n(paid),
    };
  }
  return {
    available: n(cash),
    total: n(shares),
    positions: positions.list.map((p) => ({
      key: p.fields[0].bytes,
      shares: n(p.fields[1]),
    })),
    reserve: n(reserve),
    loan,
    frozen: Number(frozen.constructor) === 1,
  };
}
export function pricingData(p: Pricing) {
  return mConStr0([
    mConStr0([
      flag(p.paused),
      p.buyer,
      p.advanceBps,
      p.exposureCap,
      p.recourseBps,
      p.originationBps,
      p.spreadShareBps,
      mConStr0([p.base, p.slope1, p.slope2, p.optimal]),
    ]),
  ]);
}
function decodePricing(u: UTxO): Pricing {
  if (!u.output.plutusData) throw new Error("Missing credit Settings datum.");
  return decodePricingRecord(
    deserializeDatum<ConStr>(u.output.plutusData).fields[0] as ConStr,
  );
}
export function decodePricingRecord(value: ConStr): Pricing {
  const f = (value as unknown as Raw).fields[0].fields;
  const [advanceBps, exposureCap, recourseBps, originationBps, spreadShareBps] =
    f.slice(2, 7).map(n);
  const [base, slope1, slope2, optimal] = f[7].fields.map(n);
  return {
    paused: Number(f[0].constructor) === 1,
    buyer: f[1].bytes,
    advanceBps,
    exposureCap,
    recourseBps,
    originationBps,
    spreadShareBps,
    base,
    slope1,
    slope2,
    optimal,
  };
}
function updatePositions(
  positions: Position[],
  key: string,
  change: bigint,
): Position[] {
  const saved = positions.find((position) => position.key === key);
  if (!saved) {
    if (change <= 0n)
      throw new Error("No shares are registered for this lender.");
    if (positions.length >= 32)
      throw new Error("The active lender list is full.");
    return [...positions, { key, shares: change }];
  }
  const shares = saved.shares + change;
  if (shares < 0n)
    throw new Error("Requested shares exceed this lender's balance.");
  return positions.flatMap((position) =>
    position.key !== key ? [position] : shares ? [{ key, shares }] : [],
  );
}

export async function mintTestUsd(
  wallet: TxWallet,
  provider: GiftCardProvider,
  network: NetworkInput,
  seed: UTxO,
  recipient: string,
): Promise<{ tx: BuiltTx; policy: string; name: string; unit: string }> {
  checkNetwork(network);
  const builder = new TxBuilder({ provider, network });
  const issuer = resolvePaymentKeyHash(recipient);
  const script = scriptFor("test_usd.mint", seed.input, [issuer]);
  const policy = resolveScriptHash(script.code, LANGUAGE_VERSION);
  const unit = policy + tokenName;
  const tx = await builder.build(
    [
      spend.pubKey({ utxo: seed }),
      ...authorizationParts({ kind: "key", hash: issuer }, undefined),
      mint.plutus({
        script,
        redeemer: { data: mConStr0([]) },
        assets: { [tokenName]: tokenSupply },
      }),
      output({
        address: recipient,
        value: { lovelace: 3_000_000n, [unit]: tokenSupply },
      }),
    ],
    { payer: wallet },
  );
  return { tx, policy, name: tokenName, unit };
}

export function authorityScript(key: string) {
  if (!bundledBlueprint) throw new Error("Run just build first.");
  return {
    code: applyParamsToScript(
      findValidator(bundledBlueprint, "freeze_authority.withdraw"),
      [builtinByteString(key)],
      "JSON",
    ),
    version: LANGUAGE_VERSION,
  };
}
export function registration(key: string) {
  return registerWithdrawalScript(authorityScript(key));
}

export class LiquidityVault {
  readonly policy: string;
  readonly address: string;
  readonly currency: string;
  private readonly builder: TxBuilder;
  private readonly script: ReturnType<typeof scriptFor>;

  constructor(
    readonly deployment: LiquidityDeployment,
    private readonly provider: GiftCardProvider,
    network: NetworkInput,
  ) {
    checkNetwork(network);
    const { administrator, seed, currencyPolicy, currencyName, settings } =
      deployment;
    this.builder = new TxBuilder({ provider, network });
    this.script = scriptFor("liquidity.mint", seed, [
      administrator,
      currencyPolicy,
      currencyName,
      settings.policyId,
      settings.tokenName,
      deployment.book,
      deployment.arbiter,
      deployment.treasury,
    ]);
    this.policy = resolveScriptHash(this.script.code, LANGUAGE_VERSION);
    this.address = this.builder.scriptAddress(this.script);
    this.currency = currencyPolicy + currencyName;
  }

  private put(state: Shares, coin: bigint) {
    const value: Record<string, bigint> = {
      lovelace: coin,
      [this.policy + poolMarker]: 1n,
    };
    const cash =
      state.available +
      state.reserve +
      (state.loan ? state.loan.repaid + state.loan.quote.recourse : 0n);
    if (cash) value[this.currency] = cash;
    return output({
      address: this.address,
      value,
      datum: { type: "inline", data: datum(state) },
    });
  }

  async initialize(wallet: TxWallet, seed: UTxO): Promise<BuiltTx> {
    assertSeed(seed, this.deployment.seed);
    return this.builder.build(
      [
        spend.pubKey({ utxo: seed }),
        ...authorizationParts(
          { kind: "key", hash: this.deployment.administrator },
          undefined,
        ),
        mint.plutus({
          script: this.script,
          redeemer: { data: mConStr0([]) },
          assets: { [poolMarker]: 1n },
        }),
        this.put(
          {
            available: 0n,
            total: 0n,
            positions: [],
            reserve: 0n,
            loan: null,
            frozen: false,
          },
          lockedAda,
        ),
      ],
      { payer: wallet },
    );
  }

  async read() {
    const unit = this.policy + poolMarker;
    const candidates = await this.provider.fetchAddressUTxOs(
      this.address,
      unit,
    );
    const utxo = candidates.find((candidate) =>
      candidate.output.amount.some(
        (asset) => asset.unit === unit && asset.quantity === "1",
      ),
    );
    if (!utxo) throw new Error("The liquidity vault has not been initialized.");
    return { utxo, state: decodeState(utxo) };
  }

  private signer(key: string) {
    return authorizationParts({ kind: "key", hash: key }, undefined);
  }

  private tag(address: string, value: bigint, id: string, role: number) {
    return value
      ? [
          output({
            address,
            value: { lovelace: 3_000_000n, [this.currency]: value },
            datum: { type: "inline", data: mConStr0([this.policy, id, role]) },
          }),
        ]
      : [];
  }

  private async settings() {
    const ref = await findSettingsUtxo(this.provider, this.deployment.settings);
    if (!ref) throw new Error("Credit Settings unavailable.");
    return ref;
  }

  async deposit(wallet: TxWallet, address: string, amount: bigint) {
    const { utxo, state } = await this.read();
    if (state.loan || state.frozen || amount <= 0n)
      throw new Error("Pool unavailable for deposits.");
    const key = resolvePaymentKeyHash(address);
    const shares = state.total
      ? (amount * state.total) / state.available
      : amount;
    if (shares <= 0n) throw new Error("Deposit rounds to zero shares.");
    return this.move(
      wallet,
      utxo,
      {
        ...state,
        available: state.available + amount,
        total: state.total + shares,
        positions: updatePositions(state.positions, key, shares),
      },
      mConStr0([key, amount]),
      [...this.signer(key), referenceInput({ utxo: await this.settings() })],
    );
  }

  async withdraw(wallet: TxWallet, address: string, shares: bigint) {
    const { utxo, state } = await this.read();
    if (state.loan || shares <= 0n || !state.total)
      throw new Error("No idle position to redeem.");
    const key = resolvePaymentKeyHash(address);
    const value = (shares * state.available) / state.total;
    return this.move(
      wallet,
      utxo,
      {
        ...state,
        available: state.available - value,
        total: state.total - shares,
        positions: updatePositions(state.positions, key, -shares),
      },
      mConStr1([key, shares]),
      [
        ...this.signer(key),
        ...this.tag(
          address,
          value,
          utxo.input.txHash,
          3 + utxo.input.outputIndex,
        ),
      ],
    );
  }

  async reserve(wallet: TxWallet, amount: bigint) {
    if (amount <= 0n)
      throw new Error("Positive reserve contribution required.");
    const { utxo, state } = await this.read();
    return this.move(
      wallet,
      utxo,
      { ...state, reserve: state.reserve + amount },
      mConStr2([amount]),
      [],
    );
  }

  async draw(
    wallet: TxWallet,
    book: InvoiceBook,
    terms: InvoiceTerms,
    supplierAddress: string,
  ) {
    if (
      book.policy !== this.deployment.book ||
      terms.financier !== this.policy ||
      resolvePaymentKeyHash(supplierAddress) !== terms.supplier
    )
      throw new Error("Invoice deployment or supplier mismatch.");
    const { utxo, state } = await this.read();
    if (state.loan || state.frozen) throw new Error("Buyer shard unavailable.");
    const [settings, bookSettings, invoice, block] = await Promise.all([
      this.settings(),
      findSettingsUtxo(this.provider, book.deployment.settings),
      book.find(invoiceMarker(terms)),
      this.provider.get("blocks/latest"),
    ]);
    if (
      !bookSettings ||
      !invoice ||
      !invoice.output.plutusData ||
      Number(
        deserializeDatum<ConStr>(invoice.output.plutusData).constructor,
      ) !== 1
    )
      throw new Error("Accepted invoice and its Settings are required.");
    const now = Number(block.time) * 1000;
    const end = Math.min(now + 120000, terms.dueAt - 1000);
    if (end <= now) throw new Error("Past funding cutoff.");
    const p = decodePricing(settings);
    if (p.buyer !== terms.buyer) throw new Error("Buyer outside this shard.");
    const quote = price(
      terms.face,
      terms.advance,
      state.available,
      now,
      terms.dueAt,
      p,
    );
    const loan = { marker: invoiceMarker(terms), terms, quote, repaid: 0n };
    return this.move(
      wallet,
      utxo,
      { ...state, available: state.available - terms.advance, loan },
      mConStr(3, []),
      [
        ...this.signer(terms.supplier),
        referenceInput({ utxo: settings }),
        referenceInput({ utxo: bookSettings }),
        validity({ from: now, until: end }),
        spend.plutus({
          utxo: invoice,
          script: book.script,
          redeemer: { data: mConStr2([]) },
        }),
        output({
          address: book.address,
          value: Object.fromEntries(
            invoice.output.amount.map((a) => [a.unit, BigInt(a.quantity)]),
          ),
          datum: { type: "inline", data: mConStr2([termsDatum(terms)]) },
        }),
        ...this.tag(
          supplierAddress,
          terms.advance - quote.recourse,
          loan.marker,
          0,
        ),
      ],
    );
  }

  async pay(wallet: TxWallet, amount: bigint) {
    const { utxo, state } = await this.read();
    const l = state.loan;
    if (!l || amount <= 0n || amount + l.repaid > l.terms.face)
      throw new Error("Payment outside outstanding face.");
    return this.move(
      wallet,
      utxo,
      { ...state, loan: { ...l, repaid: l.repaid + amount } },
      mConStr(4, [amount]),
      [],
    );
  }

  async close(wallet: TxWallet, supplier: string, treasury: string) {
    const { utxo, state } = await this.read();
    const l = state.loan;
    if (
      !l ||
      resolvePaymentKeyHash(supplier) !== l.terms.supplier ||
      resolvePaymentKeyHash(treasury) !== this.deployment.treasury
    )
      throw new Error("Settlement recipients mismatch.");
    const now = Number((await this.provider.get("blocks/latest")).time) * 1000;
    if (l.repaid < l.terms.face && now <= l.terms.dueAt)
      throw new Error("Default cutoff has not passed.");
    const out = settlement(l.repaid, l.quote, state.reserve);
    const available = state.available + out.lender;
    return this.move(
      wallet,
      utxo,
      {
        ...state,
        loan: null,
        available,
        reserve: out.reserve,
        ...(available === 0n ? { positions: [], total: 0n } : {}),
      },
      mConStr(5, []),
      [
        validity({ from: now, until: now + 120000 }),
        ...this.tag(supplier, out.supplier, l.marker, 1),
        ...this.tag(treasury, out.fee, l.marker, 2),
      ],
    );
  }

  async freeze(wallet: TxWallet, arbiterKey: string) {
    const { utxo, state } = await this.read();
    const script = authorityScript(arbiterKey);
    return this.move(wallet, utxo, { ...state, frozen: true }, mConStr(6, []), [
      ...this.signer(arbiterKey),
      ...authorizationParts(
        { kind: "script", hash: this.deployment.arbiter },
        { scriptCbor: script.code },
      ),
    ]);
  }

  async resume(wallet: TxWallet) {
    const { utxo, state } = await this.read();
    return this.move(
      wallet,
      utxo,
      { ...state, frozen: false },
      mConStr(7, []),
      this.signer(this.deployment.administrator),
    );
  }

  private move(
    wallet: TxWallet,
    utxo: UTxO,
    next: Shares,
    redeemer: Data,
    parts: PartEntry[],
  ) {
    const coin = BigInt(
      utxo.output.amount.find((a) => a.unit === "lovelace")!.quantity,
    );
    return this.builder.build(
      [
        spend.plutus({
          utxo,
          script: this.script,
          redeemer: { data: redeemer },
        }),
        this.put(next, coin),
        ...parts,
      ],
      { payer: wallet },
    );
  }
}
