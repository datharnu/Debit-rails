import { readFileSync } from "node:fs";

async function main() {
  const source = JSON.parse(
    readFileSync(
      process.argv[2] ?? "../evidence/milestone-2/costs.json",
      "utf8",
    ),
  );
  const base = (
    process.env.PREPROD_RECEIPTS_API ??
    "https://invoice-flow-odunayo.vercel.app/chain"
  ).replace(/\/$/, "");
  async function get(path: string) {
    const response = await fetch(base + "/" + path, {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error(
        "Cannot read public ledger path: " +
          path +
          " (" +
          response.status +
          ")",
      );
    return response.json();
  }
  const genesis = (await get("genesis")) as { network_magic: number };
  if (Number(genesis.network_magic) !== 1)
    throw new Error("Requires Preprod magic 1.");
  const stages = [
    "full-deposit-a",
    "full-accept",
    "full-reserve",
    "full-draw-a",
    "full-draw-b",
    "full-pay",
    "full-close",
    "full-collect-e01ee4",
    "full-collect-d7065d",
    "full-redeem-0",
    "full-redeem-1",
  ];
  const transactions = [];
  for (const stage of stages) {
    const fixture = source.transactions.find((row: any) => row.stage === stage);
    if (!fixture) throw new Error("Missing cost fixture: " + stage);
    const [metadata, redeemers] = (await Promise.all([
      get("txs/" + fixture.tx),
      get("txs/" + fixture.tx + "/redeemers"),
    ])) as [
      { hash: string; size: number; fees: string; valid_contract: boolean },
      Array<{ unit_mem: string; unit_steps: string }>,
    ];
    if (
      metadata.hash !== fixture.tx ||
      !metadata.valid_contract ||
      !Number.isSafeInteger(metadata.size) ||
      !Array.isArray(redeemers)
    )
      throw new Error("Invalid confirmed transaction metadata.");
    const memory = redeemers.reduce(
        (sum, row) => sum + BigInt(row.unit_mem),
        0n,
      ),
      steps = redeemers.reduce((sum, row) => sum + BigInt(row.unit_steps), 0n);
    if (
      metadata.fees !== fixture.fee ||
      String(memory) !== fixture.exUnits.mem ||
      String(steps) !== fixture.exUnits.steps
    )
      throw new Error(
        "Ledger values differ from recorded build metrics: " + stage,
      );
    transactions.push({
      stage,
      tx: fixture.tx,
      signedBytes: metadata.size,
      feeLovelace: metadata.fees,
      memory: String(memory),
      steps: String(steps),
      redeemers: redeemers.length,
    });
  }
  console.log(
    JSON.stringify(
      {
        network: "cardano-preprod",
        measurement:
          "Confirmed signed transaction bytes, ledger fee and sum of recorded redeemer execution units.",
        scope:
          "Two-pool fixtures using reference scripts. Not a maximum-size 32-claim benchmark; reference publication/minimum ADA are separate.",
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
