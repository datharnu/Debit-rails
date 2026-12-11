import { createHash } from "node:crypto";
import { config } from "dotenv";
import { BlockfrostProvider, MeshWallet, resolvePaymentKeyHash } from "@meshsdk/core";
import type { BuiltTx } from "@meshsdk/core";
import { InvoiceBook, invoiceMarker } from "./invoice.js";
import { waitForTx } from "./node.js";
import { launchSettings, settingsRefFor } from "./settings.js";

config({ path: "../.env.local", override: false });
config({ path: ".env.local", override: false });

const proxy = "http://127.0.0.1:4173/chain";
const provider = new BlockfrostProvider(proxy);

function required(label: string): string {
  const value = process.env[label]?.trim();
  if (!value) throw new Error(`Missing ${label}.`);
  return value;
}

async function testWallet(environmentVariable: string) {
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: required(environmentVariable).split(/\s+/) },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  return { wallet, address, key: resolvePaymentKeyHash(address) };
}

async function confirm(tx: BuiltTx) {
  await tx.sign();
  await tx.submit();
  await waitForTx(provider, tx.txHash, undefined, 300_000);
  return tx.txHash;
}

async function replay() {
  // The loopback proxy owns the Demeter credentials. Verify genesis before any
  // transaction can be signed or sent, independent of what the UI says.
  const response = await fetch(proxy + "/genesis", { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Preprod check failed with HTTP ${response.status}.`);
  const genesis = await response.json() as { network_magic?: number };
  if (Number(genesis.network_magic) !== 1) throw new Error("Expected Cardano Preprod.");
  const buyer = await testWallet("INVOICEFLOW_BUYER_MNEMONIC");
  const financier = await testWallet("INVOICEFLOW_FINANCIER_MNEMONIC");
  const supplier = required("INVOICEFLOW_SUPPLIER_ADDRESS");
  if (!supplier.startsWith("addr_test1")) throw new Error("Expected a testnet supplier address.");

  const settingsLaunch = await launchSettings({ provider, wallet: buyer.wallet, network: "preprod" });
  const settingsTx = await confirm(settingsLaunch.built);
  const buyerOutputs = await provider.fetchAddressUTxOs(buyer.address);
  const seed = buyerOutputs.find((utxo) =>
    utxo.input.txHash === settingsTx && utxo.output.amount.every(({ unit }) => unit === "lovelace"));
  if (!seed) throw new Error("The Settings transaction did not produce spendable change for the invoice registry.");
  const deployment = {
    seed: seed.input,
    administrator: buyer.key,
    buyer: buyer.key,
    settings: settingsRefFor(settingsLaunch.deployment, 0),
  };
  const book = new InvoiceBook(deployment, provider, "preprod");
  const registryTx = await confirm(await book.initialize(buyer.wallet, seed));
  const tip = await provider.get("blocks/latest");
  const terms = {
    buyer: buyer.key,
    supplier: resolvePaymentKeyHash(supplier),
    financier: financier.key,
    payableDigest: createHash("sha256").update("InvoiceFlow preprod " + registryTx).digest("hex"),
    face: 10_000_000n,
    advance: 8_000_000n,
    dueAt: Number(tip.time) * 1000 + 3_600_000,
  };
  const acceptedTx = await confirm(await book.accept(buyer.wallet, terms));
  const fundingTx = await confirm(await book.fund(financier.wallet, terms, supplier));
  console.log(JSON.stringify({
    network: "cardano-preprod",
    invoiceAddress: book.address, invoicePolicy: book.policy, deployment,
    settingsTx, registryTx, acceptedTx, fundingTx, marker: invoiceMarker(terms),
  }, null, 2));
}

replay().catch(() => {
  // Provider errors may carry request configuration. Emit no raw errors in
  // this credentialed command.
  console.error("Preprod replay did not complete. Check the running frontend proxy, test wallet balances, and Demeter port status.");
  process.exitCode = 1;
});
