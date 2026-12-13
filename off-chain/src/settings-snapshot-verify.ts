import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { BlockfrostProvider } from "@meshsdk/core";
import { verifySettingsSnapshot } from "./settings-snapshot-receipt.js";
async function main() {
  const base =
    process.env.PREPROD_RECEIPTS_API ??
    "https://invoice-flow-odunayo.vercel.app/chain";
  const p = new BlockfrostProvider(base);
  if (Number((await p.get("genesis")).network_magic) !== 1)
    throw new Error("Requires Preprod magic 1.");
  const rows = readFileSync(
    process.argv[2] ?? "../evidence/library-extension/settings-preprod.jsonl",
    "utf8",
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const verified = await verifySettingsSnapshot(p, "preprod", rows);
  if (process.argv.includes("--negative")) {
    const cases = [
      [
        "old fee changed",
        (d: any) => {
          d.old.originationBps = "999";
        },
      ],
      [
        "new cap changed",
        (d: any) => {
          d.changed.exposureCap = "999";
        },
      ],
      [
        "application delay changed",
        (d: any) => {
          d.credit.applyDelay += 1000;
        },
      ],
      [
        "pool policy changed",
        (d: any) => {
          d.pools[0].policy = "00".repeat(28);
        },
      ],
    ] as const;
    const rejected = [];
    for (const [name, alter] of cases) {
      const copy = structuredClone(rows);
      alter([...copy].reverse().find((r) => r.stage === "snapshot-deployment"));
      await assert.rejects(() => verifySettingsSnapshot(p, "preprod", copy));
      rejected.push(name);
    }
    console.log(
      JSON.stringify(
        {
          category: "read-only receipt tampering; no transactions submitted",
          positiveBaselinePassed: true,
          rejected,
        },
        null,
        2,
      ),
    );
  } else console.log(JSON.stringify(verified, null, 2));
}
main().catch((e) => {
  console.error(
    e instanceof Error ? e.message : "Settings proof verification failed.",
  );
  process.exitCode = 1;
});
