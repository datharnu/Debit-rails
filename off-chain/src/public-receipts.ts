import { readFile } from "node:fs/promises";
import { BlockfrostProvider } from "@meshsdk/core";
import { verifyReceipt, type Receipt } from "./receipt.js";
import { scenarioCases } from "./cases.js";

async function main() {
  const path = process.argv[2];
  const single = process.argv[3];
  const expected = single ? scenarioCases.filter(candidate => candidate.name === single) : scenarioCases;
  if (expected.length === 0) throw new Error("Unknown scenario.");
  if (!path) throw new Error("Supply the public receipts.jsonl path.");
  const base = process.env.PREPROD_RECEIPTS_API ??
    "https://invoice-flow-odunayo.vercel.app/chain";
  const input = await readFile(path, "utf8");
  const genesis = await fetch(base + "/genesis", { signal: AbortSignal.timeout(15000) });
  if (
    !genesis.ok ||
    Number(
      ((await genesis.json()) as { network_magic: number }).network_magic,
    ) !== 1
  )
    throw new Error("A reachable Preprod frontend proxy is required.");
  const provider = new BlockfrostProvider(base);
  const lines = input
    .trim()
    .split(/\r?\n/)
    .map((l) => JSON.parse(l))
    .filter((r) => r.scenario && (!single || r.scenario === single));
  if (
    lines.length !== expected.length ||
    !expected.every(
      (s) => lines.filter((r) => r.scenario === s.name).length === 1,
    )
  )
    throw new Error(
      "The receipt set is missing a required scenario or contains duplicates.",
    );
  for (const row of lines as Receipt[]) {
    if (row.network !== "cardano-preprod")
      throw new Error("Expected public Preprod receipts.");
    console.log(
      JSON.stringify(await verifyReceipt(provider, row), (_, v) =>
        typeof v === "bigint" ? String(v) : v,
      ),
    );
  }
}
main().catch((error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") console.error("The public four-scenario receipt manifest is missing.");
  console.error(
    "Preprod verification failed. Check the network proxy, receipt set and confirmed outputs.",
  );
  process.exitCode = 1;
});
