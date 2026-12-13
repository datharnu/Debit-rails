import { readFileSync } from "node:fs";
import { BlockfrostProvider, type UTxO } from "@meshsdk/core";
import assert from "node:assert/strict";
import { ReceivableContract } from "./receivable-contract.js";
import {
  verifyReceivableReceipt,
  type ReceiptV2,
} from "./receivable-receipt.js";
async function main() {
  const path = process.argv[2];
  if (!path) throw new Error("Supply the v2 Preprod manifest path.");
  const base =
    process.env.PREPROD_RECEIPTS_API ??
    "https://invoice-flow-odunayo.vercel.app/chain";
  const response = await fetch(base + "/genesis", {
    signal: AbortSignal.timeout(15000),
  });
  if (
    !response.ok ||
    Number(
      ((await response.json()) as { network_magic: number }).network_magic,
    ) !== 1
  )
    throw new Error("Requires Preprod network magic 1.");
  const provider = new BlockfrostProvider(base);
  const rows = readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const deployments = rows.filter((row) => row.stage === "deployment");
  assert.equal(
    deployments.length,
    1,
    "Expected one deployment in the manifest.",
  );
  const contract = new ReceivableContract(
    deployments[0].deployment,
    provider,
    "preprod",
  );
  const receipts = rows.filter(
    (row) => row.stage === "receipt" && row.network === "cardano-preprod",
  ) as ReceiptV2[];
  if (
    receipts.length !== 3 ||
    !["full", "partial", "default"].every(
      (name) => receipts.filter((row) => row.scenario === name).length === 1,
    )
  )
    throw new Error(
      "Require exactly one verified receipt per full, partial and default scenario.",
    );
  for (const row of receipts) {
    assert.equal(row.policy, contract.policy);
    assert.equal(row.address, contract.address);
    assert.equal(row.currency, contract.currency);
    console.log(
      JSON.stringify(
        await verifyReceivableReceipt(provider, row),
        (_, value) => (typeof value === "bigint" ? String(value) : value),
      ),
    );
  }
  const race = rows.find((row) => row.stage === "simultaneous-race-confirmed");
  assert.ok(race, "Missing simultaneous race proof.");
  assert.equal(new Set(race.attempted).size, 2);
  assert.ok(race.attempted.includes(race.winner));
  const accepted = (await provider.fetchUTxOs(race.acceptance)).find(
    (output) => output.input.outputIndex === race.input.outputIndex,
  );
  assert.ok(accepted);
  assert.equal(contract.decode(accepted).claims.length, 0);
  const marker = contract.marker(contract.decode(accepted).terms);
  const winner = (await provider.fetchUTxOs(race.winner)).find((output) =>
    output.output.amount.some(
      (asset) =>
        asset.unit === contract.policy + marker && asset.quantity === "1",
    ),
  );
  assert.ok(winner);
  const funded = contract.decode(winner);
  assert.equal(funded.claims.length, 1);
  assert.equal(funded.claims[0].principal, funded.terms.limit);
  async function consumes(hash: string, input: UTxO["input"]) {
    const body = await provider.get("txs/" + hash + "/utxos");
    assert.ok(
      body.inputs.some(
        (item: {
          tx_hash: string;
          output_index: number;
          reference?: boolean;
          collateral?: boolean;
        }) =>
          !item.reference &&
          !item.collateral &&
          item.tx_hash === input.txHash &&
          item.output_index === input.outputIndex,
      ),
    );
  }
  await consumes(race.winner, race.input);
  const parallel = rows.find(
    (row) => row.stage === "independent-invoices-confirmed",
  );
  assert.ok(parallel);
  assert.equal(new Set(parallel.transactions).size, 2);
  assert.notDeepEqual(parallel.inputs[0], parallel.inputs[1]);
  for (let index = 0; index < 2; index++)
    await consumes(parallel.transactions[index], parallel.inputs[index]);
  const live = await provider.fetchAddressUTxOs(contract.address);
  const invoices = live.filter((output) =>
    output.output.amount.some(
      (asset) =>
        asset.unit.startsWith(contract.policy) &&
        asset.unit.length > contract.policy.length,
    ),
  );
  assert.equal(
    invoices.filter((output) => {
      const state = contract.decode(output);
      return !state.closed && state.claims.length > 0;
    }).length,
    0,
    "A financed invoice remains open.",
  );
  console.log(
    JSON.stringify({
      concurrencyVerified: true,
      winner: race.winner,
      parallel: parallel.transactions,
      openFinancedInvoices: 0,
    }),
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Receipt verification failed.",
  );
  process.exitCode = 1;
});
