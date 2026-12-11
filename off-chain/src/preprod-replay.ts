import { appendFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { runCore } from "./core-replay.js";
import { authorityScript } from "./liquidity.js";
import { config } from "dotenv";
import {
  BlockfrostProvider,
  MeshWallet,
  resolvePaymentKeyHash,
  resolveScriptHash,
  serializeRewardAddress,
} from "@meshsdk/core";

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
    key: {
      type: "mnemonic",
      words: required(environmentVariable).split(/\s+/),
    },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  return { wallet, address, key: resolvePaymentKeyHash(address) };
}

async function replay() {
  // The loopback proxy owns the Demeter credentials. Verify genesis before any
  // transaction can be signed or sent, independent of what the UI says.
  const response = await fetch(proxy + "/genesis", {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok)
    throw new Error(`Preprod check failed with HTTP ${response.status}.`);
  const genesis = (await response.json()) as { network_magic?: number };
  if (Number(genesis.network_magic) !== 1)
    throw new Error("Expected Cardano Preprod.");
  const buyer = await testWallet("INVOICEFLOW_BUYER_MNEMONIC");
  const financier = await testWallet("INVOICEFLOW_FINANCIER_MNEMONIC");
  const supplier = await testWallet("INVOICEFLOW_SUPPLIER_MNEMONIC");
  const reward = serializeRewardAddress(
    resolveScriptHash(authorityScript(buyer.key).code, "V3"),
    true,
    0,
  );
  const account = await fetch(proxy + "/accounts/" + reward);
  if (!account.ok && account.status !== 404)
    throw new Error("Cannot verify arbiter registration");
  const registered =
    account.ok &&
    ((await account.json()) as { active: boolean }).active === true;
  const ledger = await mkdtemp(resolve("../preprod-run-"));
  console.log("Public transaction receipts directory", ledger);
  await runCore(
    provider,
    "preprod",
    { buyer, supplier, lender: financier },
    true,
    (row) => {
      const line = JSON.stringify(row, (_, v) =>
        typeof v === "bigint" ? v.toString() : v,
      );
      appendFileSync(resolve(ledger, "receipts.jsonl"), line + "\n");
      console.log(line);
    },
    registered,
  );
}
replay().catch(() => {
  // Provider errors may carry request configuration. Emit no raw errors in
  // this credentialed command.
  console.error(
    "Preprod replay did not complete. Check the running frontend proxy, test wallet balances, and Demeter port status.",
  );
  process.exitCode = 1;
});
