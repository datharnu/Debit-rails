import { authorizationParts } from "@contracts-library/meshjs";
import { blake2b } from "@noble/hashes/blake2b";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import {
  applyParamsToScript, builtinByteString, deserializeDatum, mConStr0, mConStr1,
  mConStr2, mint, networkConfig, output, outputReference, referenceInput, resolvePaymentKeyHash,
  resolveScriptHash, spend, TxBuilder, validity,
} from "@meshsdk/core";
import type { BuiltTx, ConStr, NetworkInput, TxWallet, UTxO } from "@meshsdk/core";
import {
  bundledBlueprint, findSettingsUtxo, findValidator, LANGUAGE_VERSION,
} from "./contract.js";
import type { GiftCardProvider, SeedUtxo, SettingsRef } from "./contract.js";

export type InvoiceTerms = {
  buyer: string;
  supplier: string;
  financier: string;
  payableDigest: string;
  face: bigint;
  advance: bigint;
  dueAt: number;
};

export type InvoiceDeployment = {
  seed: SeedUtxo;
  administrator: string;
  buyer: string;
  settings: SettingsRef;
};

const deposit = 3_000_000n;

function requireHex(value: string, bytes: number): void {
  if (value.length !== bytes * 2 || !/^[a-f0-9]+$/.test(value)) {
    throw new Error(`Expected a lowercase ${bytes}-byte hex value.`);
  }
}

export function invoiceMarker(terms: Pick<InvoiceTerms, "buyer" | "payableDigest">): string {
  requireHex(terms.buyer, 28);
  requireHex(terms.payableDigest, 32);
  return bytesToHex(blake2b(hexToBytes(terms.buyer + terms.payableDigest), { dkLen: 32 }));
}

export function termsDatum(terms: InvoiceTerms) {
  requireHex(terms.supplier, 28);
  requireHex(terms.financier, 28);
  if (!Number.isSafeInteger(terms.dueAt) || terms.dueAt <= 0 ||
      terms.supplier === terms.financier || terms.advance <= 0n || terms.face < terms.advance) {
    throw new Error("Invalid invoice terms.");
  }
  return mConStr0([
    terms.buyer, terms.supplier, terms.financier, terms.payableDigest,
    terms.face, terms.advance, terms.dueAt,
  ]);
}

function inlineDatum(utxo: UTxO): ConStr {
  if (!utxo.output.plutusData) throw new Error("Expected inline invoice state.");
  return deserializeDatum<ConStr>(utxo.output.plutusData);
}

function registryDatum(used: string[]) {
  return mConStr0([used]);
}

function lockedLovelace(utxo: UTxO): bigint {
  return BigInt(utxo.output.amount.find((asset) => asset.unit === "lovelace")?.quantity ?? "0");
}

export class InvoiceBook {
  readonly address: string;
  readonly policy: string;
  private readonly builder: TxBuilder;
  readonly script: { code: string; version: typeof LANGUAGE_VERSION };

  constructor(
    readonly deployment: InvoiceDeployment,
    private readonly provider: GiftCardProvider,
    network: NetworkInput,
  ) {
    if (networkConfig(network).networkId !== 0) throw new Error("InvoiceFlow is for test networks.");
    if (!bundledBlueprint) throw new Error("Run just build to generate the invoice blueprint.");
    const { seed, administrator, buyer, settings } = deployment;
    requireHex(seed.txHash, 32);
    requireHex(administrator, 28);
    requireHex(buyer, 28);
    requireHex(settings.policyId, 28);
    this.builder = new TxBuilder({ provider, network });
    const code = applyParamsToScript(findValidator(bundledBlueprint, "invoice_book.mint"), [
      outputReference(seed.txHash, seed.outputIndex),
      builtinByteString(administrator),
      builtinByteString(buyer),
      builtinByteString(settings.policyId),
      builtinByteString(settings.tokenName),
    ], "JSON");
    this.script = { code, version: LANGUAGE_VERSION };
    this.address = this.builder.scriptAddress(this.script);
    this.policy = resolveScriptHash(code, LANGUAGE_VERSION);
  }

  async find(name = ""): Promise<UTxO | undefined> {
    const unit = this.policy + name;
    const rows = await this.provider.fetchAddressUTxOs(this.address, unit);
    return rows.find((utxo) =>
      utxo.output.amount.some((asset) => asset.unit === unit && asset.quantity === "1"));
  }

  async initialize(wallet: TxWallet, seed: UTxO): Promise<BuiltTx> {
    if (seed.input.txHash !== this.deployment.seed.txHash ||
        seed.input.outputIndex !== this.deployment.seed.outputIndex) {
      throw new Error("The seed UTxO does not match this deployment.");
    }
    return this.builder.build([
      spend.pubKey({ utxo: seed }),
      ...authorizationParts({ kind: "key", hash: this.deployment.administrator }, undefined),
      mint.plutus({ script: this.script, redeemer: { data: mConStr0([]) }, assets: { "": 1n } }),
      output({
        address: this.address, value: { lovelace: deposit, [this.policy]: 1n },
        datum: { type: "inline", data: registryDatum([]) },
      }),
    ], { payer: wallet });
  }

  async accept(wallet: TxWallet, terms: InvoiceTerms): Promise<BuiltTx> {
    if (terms.buyer !== this.deployment.buyer) throw new Error("Buyer is outside this deployment.");
    const id = invoiceMarker(terms);
    const registry = await this.find();
    if (!registry) throw new Error("Initialize the invoice registry first.");
    const raw = inlineDatum(registry);
    if (Number(raw.constructor) !== 0) throw new Error("Invalid registry datum.");
    const used = (raw.fields[0] as { list: { bytes: string }[] }).list.map(({ bytes }) => bytes);
    if (used.includes(id)) throw new Error("Payable is already registered.");
    if (used.length >= 64) throw new Error("This registry has reached its capacity.");
    const data = termsDatum(terms);
    return this.builder.build([
      ...await this.liveParts(terms.dueAt, terms.buyer),
      spend.plutus({ utxo: registry, script: this.script, redeemer: { data: mConStr0([data]) } }),
      mint.plutus({ script: this.script, redeemer: { data: mConStr1([]) }, assets: { [id]: 1n } }),
      output({
        address: this.address, value: { lovelace: lockedLovelace(registry) + 170_000n, [this.policy]: 1n },
        datum: { type: "inline", data: registryDatum([id, ...used]) },
      }),
      output({
        address: this.address, value: { lovelace: deposit, [this.policy + id]: 1n },
        datum: { type: "inline", data: mConStr1([data]) },
      }),
    ], { payer: wallet });
  }

  async fund(wallet: TxWallet, terms: InvoiceTerms, supplierAddress: string): Promise<BuiltTx> {
    if (resolvePaymentKeyHash(supplierAddress) !== terms.supplier) {
      throw new Error("Supplier address does not match the signed terms.");
    }
    const id = invoiceMarker(terms);
    const invoice = await this.find(id);
    if (!invoice || Number(inlineDatum(invoice).constructor) !== 1) {
      throw new Error("Invoice is missing or is no longer accepted for funding.");
    }
    return this.builder.build([
      ...await this.liveParts(terms.dueAt, terms.financier),
      spend.plutus({ utxo: invoice, script: this.script, redeemer: { data: mConStr1([]) } }),
      output({
        address: this.address, value: { lovelace: lockedLovelace(invoice), [this.policy + id]: 1n },
        datum: { type: "inline", data: mConStr2([termsDatum(terms)]) },
      }),
      output({ address: supplierAddress, value: { lovelace: terms.advance } }),
    ], { payer: wallet });
  }

  private async liveParts(dueAt: number, signer: string) {
    const [settings, tip] = await Promise.all([
      findSettingsUtxo(this.provider, this.deployment.settings),
      this.provider.get("blocks/latest"),
    ]);
    if (!settings) throw new Error("The configured ContractsLibrary Settings NFT is unavailable.");
    const now = Number(tip.time) * 1000;
    if (!Number.isSafeInteger(now) || now + 2_000 >= dueAt) {
      throw new Error("Invoice is past its funding cutoff.");
    }
    return [
      ...authorizationParts({ kind: "key", hash: signer }, undefined),
      referenceInput({ utxo: settings }),
      validity({ from: now, until: Math.min(now + 120_000, dueAt - 1) }),
    ];
  }
}
