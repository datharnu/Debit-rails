import { readFileSync } from "node:fs";
import { BlockfrostProvider } from "@meshsdk/core";
import { verifyPoolReplay } from "./pool-receipt.js";
async function main() {
  const path = process.argv[2];
  if (!path) throw new Error("Supply the milestone-two public journal.");
  const base =
    process.env.PREPROD_RECEIPTS_API ??
    "https://invoice-flow-odunayo.vercel.app/chain";
  const genesis = await fetch(base + "/genesis", {
    signal: AbortSignal.timeout(15000),
  });
  if (
    !genesis.ok ||
    Number(
      ((await genesis.json()) as { network_magic: number }).network_magic,
    ) !== 1
  )
    throw new Error("Requires Preprod network magic 1.");
  const rows = readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  console.log(
    JSON.stringify(
      await verifyPoolReplay(new BlockfrostProvider(base), rows, "preprod"),
      (_, value) => (typeof value === "bigint" ? String(value) : value),
    ),
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error
      ? error.message
      : "Pool receipt verification failed.",
  );
  process.exitCode = 1;
});
