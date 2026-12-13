import { config } from "dotenv";
import { readFileSync, existsSync, mkdirSync, appendFileSync } from "node:fs";
import {
  BlockfrostProvider,
  MeshWallet,
  resolvePaymentKeyHash,
  TxBuilder,
} from "@meshsdk/core";
import { runExpiryReplay } from "./expiry-replay.js";
config({ path: "../.env.local", quiet: true });
async function main() {
  const path = "../evidence/judge-ready/expiry-preprod.jsonl";
  if (existsSync(path) && process.env.EXPIRY_RESUME !== "1")
    throw new Error(
      "Expiry journal already exists. Inspect its invoice and pending transaction before any retry.",
    );
  const base = "http://127.0.0.1:4173/chain",
    genesis = await fetch(base + "/genesis");
  if (
    !genesis.ok ||
    Number(
      ((await genesis.json()) as { network_magic: number }).network_magic,
    ) !== 1
  )
    throw new Error("Requires Preprod magic 1.");
  const provider = new BlockfrostProvider(base);
  const words = process.env.INVOICEFLOW_BUYER_MNEMONIC?.trim().split(/\s+/);
  if (!words?.length) throw new Error("Missing test buyer.");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress(),
    key = resolvePaymentKeyHash(address);
  const rows = readFileSync("../evidence/milestone-2/preprod.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const deployment = rows.findLast((r) => r.stage === "deployment").book;
  if (deployment.buyer !== key)
    throw new Error("Configured test buyer differs from published deployment.");
  mkdirSync("../evidence/judge-ready", { recursive: true });
  const prior = existsSync(path)
    ? readFileSync(path, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [];
  const existing = prior.length
    ? {
        deployment: prior.find((r) => r.stage === "expiry-deployment")
          .deployment,
        terms: prior.find((r) => r.stage === "expiry-terms")?.terms,
      }
    : undefined;
  const spentInputs: { txHash: string; outputIndex: number }[] = [];
  for (const row of rows.filter((r) => r.stage === "reference-republished")) {
    const history = await provider.get("txs/" + row.tx + "/utxos");
    for (const input of history.inputs.filter(
      (i: any) => !i.reference && !i.collateral,
    ))
      spentInputs.push({
        txHash: input.tx_hash,
        outputIndex: input.output_index,
      });
  }
  for (const row of prior.filter((r) => r.stage.endsWith("-submitted"))) {
    try {
      const history = await provider.get("txs/" + row.tx + "/utxos");
      for (const input of history.inputs.filter(
        (i: any) => !i.reference && !i.collateral,
      ))
        spentInputs.push({
          txHash: input.tx_hash,
          outputIndex: input.output_index,
        });
    } catch {
      if (!row.signedTx) continue;
      const response = await fetch(base + "/txs/" + row.tx);
      if (response.status !== 404)
        throw new Error("Pending transaction status is uncertain.");
      const built = await new TxBuilder({
        provider,
        network: "preprod",
      }).fromCbor(row.signedTx);
      let impossible = false;
      for (const input of [
        ...built.inputs,
        ...(built.collateral?.inputs ?? []),
      ]) {
        const history = await provider.get("txs/" + input.txHash + "/utxos");
        if (
          history.outputs.some(
            (o: any) =>
              o.output_index === input.outputIndex && o.consumed_by_tx,
          ) ||
          spentInputs.some(
            (i) =>
              i.txHash === input.txHash && i.outputIndex === input.outputIndex,
          )
        )
          impossible = true;
      }
      if (!impossible)
        throw new Error(
          "An unconfirmed signed transaction can still land. Recheck it; do not rebuild.",
        );
    }
  }
  const published = rows.findLast((r) => r.stage === "deployment");
  const protectedInputs = [
    published.bookReference,
    ...published.pools.map((p: any) => p.reference),
  ];
  await runExpiryReplay(
    provider,
    "preprod",
    { wallet, address, key },
    deployment,
    (row) => {
      const line = JSON.stringify(row, (_, v) =>
        typeof v === "bigint" ? String(v) : v,
      );
      appendFileSync(path, line + "\n");
      console.log(
        JSON.stringify({ ...row, signedTx: undefined }, (_, v) =>
          typeof v === "bigint" ? String(v) : v,
        ),
      );
    },
    { existing, protectedInputs, spentInputs },
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Expiry replay failed.",
  );
  process.exitCode = 1;
});
