import { config } from "dotenv";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  statSync,
  readFileSync,
} from "node:fs";
import {
  BlockfrostProvider,
  MeshWallet,
  resolvePaymentKeyHash,
  resolveScriptHash,
  serializeRewardAddress,
} from "@meshsdk/core";
import { recoverPoolSetup } from "./pool-recover-setup.js";
import { runPoolReplay } from "./pool-replay.js";
import { authorityScript } from "./liquidity.js";
config({ path: "../.env.local", quiet: true });
async function main() {
  const path = "../evidence/milestone-2/preprod.jsonl";
  const resuming = existsSync(path) && statSync(path).size > 0;
  if (resuming && process.env.POOL_RESUME_SETUP !== "1")
    throw new Error(
      "A pool journal exists. Inspect it and select setup recovery explicitly.",
    );
  const base = "http://127.0.0.1:4173/chain";
  const response = await fetch(base + "/genesis", {
    signal: AbortSignal.timeout(15000),
  });
  if (
    !response.ok ||
    Number(
      ((await response.json()) as { network_magic: number }).network_magic,
    ) !== 1
  )
    throw new Error("Requires actual Preprod genesis magic 1.");
  const provider = new BlockfrostProvider(base);
  async function actor(name: string, accountIndex = 0) {
    const words = process.env[name]?.trim().split(/\s+/);
    if (!words?.length) throw new Error("Missing test-wallet configuration.");
    const wallet = new MeshWallet({
      networkId: 0,
      fetcher: provider,
      submitter: provider,
      accountIndex,
      key: { type: "mnemonic", words },
    });
    await wallet.init();
    const address = await wallet.getChangeAddress();
    return { wallet, address, key: resolvePaymentKeyHash(address) };
  }
  const actors = {
    buyer: await actor("INVOICEFLOW_BUYER_MNEMONIC"),
    supplier: await actor("INVOICEFLOW_SUPPLIER_MNEMONIC"),
    lenderA: await actor("INVOICEFLOW_FINANCIER_MNEMONIC"),
    lenderB: await actor("INVOICEFLOW_FINANCIER_MNEMONIC", 1),
  };
  const reward = serializeRewardAddress(
    resolveScriptHash(authorityScript(actors.buyer.key).code, "V3"),
    true,
    0,
  );
  const history = await fetch(
    base + "/accounts/" + reward + "/registrations?order=desc&count=1",
  );
  if (!history.ok && history.status !== 404)
    throw new Error("Cannot verify freeze authority registration.");
  const certificates = history.ok ? await history.json() : [];
  if (
    !Array.isArray(certificates) ||
    (certificates.length &&
      !["registered", "deregistered"].includes(certificates[0].action))
  )
    throw new Error("Unexpected registration history.");
  let existing;
  if (resuming) {
    const rows = readFileSync(path, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    existing = await recoverPoolSetup(
      provider,
      "preprod",
      rows,
      actors.buyer.key,
    );
    for (const row of rows.filter(
      (row) =>
        row.stage.startsWith("publish-reference-script-") &&
        row.stage.endsWith("-submitted"),
    )) {
      if (
        rows.some(
          (confirmed) =>
            confirmed.tx === row.tx && !confirmed.stage.endsWith("-submitted"),
        )
      )
        continue;
      const found = await fetch(base + "/txs/" + row.tx);
      if (found.status !== 404)
        throw new Error(
          "Publication may already be confirmed. Inspect its reference output before rebuilding.",
        );
    }
    appendFileSync(
      path,
      JSON.stringify({
        network: "cardano-preprod",
        stage: "setup-recovered",
        book: existing.book,
        pools: existing.pools,
      }) + "\n",
    );
  }
  mkdirSync("../evidence/milestone-2", { recursive: true });
  await runPoolReplay(
    provider,
    "preprod",
    actors,
    (row) => {
      const line = JSON.stringify(
        { network: "cardano-preprod", ...row },
        (_, value) => (typeof value === "bigint" ? String(value) : value),
      );
      appendFileSync(path, line + "\n");
      console.info(
        JSON.stringify({ ...row, signedTx: undefined }, (_, value) =>
          typeof value === "bigint" ? String(value) : value,
        ),
      );
    },
    ["full", "partial", "default"],
    { registered: certificates[0]?.action === "registered", existing },
  );
}
main().catch((error) => {
  const fields = new Set([
    "",
    "code",
    "phase",
    "message",
    "info",
    "reason",
    "error",
    "body",
    "detail",
    "status",
    "kind",
    "details",
  ]);
  console.error(
    "Pool Preprod replay failed",
    JSON.stringify(
      error instanceof Error
        ? {
            message: error.message,
            code: (error as any).code,
            phase: (error as any).phase,
            details: (error as any).details,
          }
        : error,
      (key, value) => (fields.has(key) ? value : undefined),
    ),
  );
  process.exitCode = 1;
});
