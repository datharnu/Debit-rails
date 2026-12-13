import { readFileSync } from "node:fs";
import { BlockfrostProvider } from "@meshsdk/core";
import { verifyExpiryRefund } from "./expiry-receipt.js";
async function main() {
  const base =
    process.env.PREPROD_RECEIPTS_API ??
    "https://invoice-flow-odunayo.vercel.app/chain";
  const provider = new BlockfrostProvider(base);
  if (Number((await provider.get("genesis")).network_magic) !== 1)
    throw new Error("Requires Preprod magic 1.");
  const rows = readFileSync(
    process.argv[2] ?? "../evidence/judge-ready/expiry-preprod.jsonl",
    "utf8",
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  console.log(
    JSON.stringify(await verifyExpiryRefund(provider, "preprod", rows)),
  );
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : "Expiry verification failed.");
  process.exitCode = 1;
});
