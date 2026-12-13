import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

async function main() {
  const rows = readFileSync(
    process.argv[2] ?? "../evidence/library-extension/settings-preprod.jsonl",
    "utf8",
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.ok(
    rows.some((r) => r.stage === "settings-snapshot-complete"),
    "Replay is incomplete.",
  );
  const base = (
    process.env.PREPROD_RECEIPTS_API ??
    "https://invoice-flow-odunayo.vercel.app/chain"
  ).replace(/\/$/, "");
  async function get<T>(path: string): Promise<T> {
    const response = await fetch(base + "/" + path, {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error(
        `Public ledger read failed: ${path} (${response.status})`,
      );
    return response.json() as Promise<T>;
  }
  assert.equal(
    Number((await get<{ network_magic: number }>("genesis")).network_magic),
    1,
  );
  const stages = [
    "credit-settings",
    "propose-credit",
    "draw-old-current",
    "apply-credit",
    "draw-new-current",
    "close",
    "collect-0",
    "redeem-0",
    "collect-1",
    "redeem-1",
  ];
  const transactions = [];
  for (const stage of stages) {
    const row = [...rows].reverse().find((r) => r.stage === stage);
    assert.ok(row, "Missing " + stage);
    const [metadata, redeemers] = await Promise.all([
      get<{
        hash: string;
        valid_contract: boolean;
        size: number;
        fees: string;
      }>("txs/" + row.tx),
      get<Array<{ unit_mem: string; unit_steps: string }>>(
        "txs/" + row.tx + "/redeemers",
      ),
    ]);
    assert.equal(metadata.hash, row.tx);
    assert.equal(metadata.valid_contract, true);
    assert.ok(Number.isSafeInteger(metadata.size));
    assert.ok(Array.isArray(redeemers));
    const memory = String(
      redeemers.reduce((sum: bigint, r: any) => sum + BigInt(r.unit_mem), 0n),
    );
    const steps = String(
      redeemers.reduce((sum: bigint, r: any) => sum + BigInt(r.unit_steps), 0n),
    );
    assert.equal(metadata.fees, row.fee);
    assert.equal(memory, row.exUnits.mem);
    assert.equal(steps, row.exUnits.steps);
    transactions.push({
      stage,
      tx: row.tx,
      signedBytes: metadata.size,
      feeLovelace: metadata.fees,
      memory,
      steps,
      redeemers: redeemers.length,
    });
  }
  console.log(
    JSON.stringify(
      {
        network: "cardano-preprod",
        scope:
          "Separate snapshot extension, two pools, reference scripts; not maximum-size measurements. Signed bytes, charged fees and recorded redeemer budgets read from confirmed ledger metadata.",
        transactions,
      },
      null,
      2,
    ),
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Cost verification failed.",
  );
  process.exitCode = 1;
});
