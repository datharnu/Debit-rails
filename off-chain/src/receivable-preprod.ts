import { config } from "dotenv";
import { mkdirSync, appendFileSync, readFileSync } from "node:fs";
import {
  BlockfrostProvider,
  MeshWallet,
  resolvePaymentKeyHash,
} from "@meshsdk/core";
import { runReceivableReplay } from "./receivable-replay.js";
config({ path: "../.env.local", quiet: true });
async function main() {
  const base = "http://127.0.0.1:4173/chain";
  const genesis = (await (await fetch(base + "/genesis")).json()) as {
    network_magic: number;
  };
  if (Number(genesis.network_magic) !== 1)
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
  mkdirSync("../evidence/v2", { recursive: true });
  const resume = process.env.V2_RESUME_MANIFEST;
  const rows = resume
    ? readFileSync(resume, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [];
  const deployment = [...rows]
    .reverse()
    .find((row) => row.stage === "deployment")?.deployment;
  if (resume && !deployment) throw new Error("Resume deployment missing.");
  const completed = new Set(
    rows
      .filter((row) => row.stage === "receipt" && row.policy)
      .map((row) => row.scenario),
  );
  await runReceivableReplay(
    provider,
    "preprod",
    {
      buyer: await actor("INVOICEFLOW_BUYER_MNEMONIC"),
      supplier: await actor("INVOICEFLOW_SUPPLIER_MNEMONIC"),
      lenderA: await actor("INVOICEFLOW_FINANCIER_MNEMONIC"),
      lenderB: await actor("INVOICEFLOW_FINANCIER_MNEMONIC", 1),
    },
    (row) => {
      const line = JSON.stringify(
        { network: "cardano-preprod", ...row },
        (_, value) => (typeof value === "bigint" ? String(value) : value),
      );
      appendFileSync("../evidence/v2/preprod.jsonl", line + "\n");
      console.info(line);
    },
    {
      deployment,
      attempt: process.env.V2_ATTEMPT,
      raceOnly: process.env.V2_RACE_ONLY === "1",
      scenarios:
        process.env.V2_RACE_ONLY === "1"
          ? []
          : ["full", "partial", "default"].filter(
              (name) => !completed.has(name),
            ),
    },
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
    "V2 Preprod replay failed",
    error instanceof Error
      ? error.message
      : JSON.stringify(error, (key, value) =>
          fields.has(key) ? value : undefined,
        ),
  );
  process.exitCode = 1;
});
