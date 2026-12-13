import { strict as assert } from "node:assert";
import {
  deserializeDatum,
  resolvePaymentKeyHash,
  type NetworkInput,
  type UTxO,
} from "@meshsdk/core";
import { ReceivableContract } from "./receivable-contract.js";
import type { ChainProvider } from "./node.js";
export async function verifyExpiryRefund(
  provider: ChainProvider,
  network: NetworkInput,
  rows: any[],
) {
  const deployment = rows.find((r) => r.stage === "expiry-deployment"),
    verified = rows.find((r) => r.stage === "expiry-verified");
  assert.ok(deployment && verified, "Missing completed expiry evidence.");
  const book = new ReceivableContract(
    deployment.deployment,
    provider,
    network,
    "receivable_recovery.mint",
  );
  assert.equal(book.policy, deployment.policy);
  assert.equal(book.policy, verified.policy);
  const tx = await provider.get("txs/" + verified.refund + "/utxos");
  const marker = book.policy + verified.marker;
  const amount = (u: UTxO, unit: string) =>
    BigInt(u.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
  const inputs = tx.inputs.filter(
    (i: any) =>
      !i.reference &&
      !i.collateral &&
      i.address === book.address &&
      i.amount.some((a: any) => a.unit === marker && a.quantity === "1"),
  );
  assert.equal(inputs.length, 1);
  const previous = (await provider.fetchUTxOs(inputs[0].tx_hash)).find(
    (u) => u.input.outputIndex === inputs[0].output_index,
  )!;
  const before = book.decode(previous);
  assert.equal(before.closed, false);
  assert.equal(before.paid, 0n);
  assert.equal(before.claims.length, 0);
  assert.equal(before.reserve, 40000n);
  const outputs = await provider.fetchUTxOs(verified.refund),
    terminal = outputs.filter(
      (u) => u.output.address === book.address && amount(u, marker) === 1n,
    );
  assert.equal(terminal.length, 1);
  assert.deepEqual(book.decode(terminal[0]), { ...before, closed: true });
  assert.equal(amount(terminal[0], book.currency), 0n);
  assert.ok(amount(terminal[0], "lovelace") >= amount(previous, "lovelace"));
  const payouts = outputs.filter((u) => {
    if (!u.output.plutusData) return false;
    const d = deserializeDatum<any>(u.output.plutusData);
    return (
      Number(d.constructor) === 0 &&
      d.fields?.length === 3 &&
      d.fields[0].bytes === book.policy &&
      d.fields[1].bytes === verified.marker &&
      Number(d.fields[2].int) === 4
    );
  });
  assert.equal(payouts.length, 1);
  assert.equal(
    resolvePaymentKeyHash(payouts[0].output.address),
    book.deployment.buyer,
  );
  assert.equal(amount(payouts[0], book.currency), before.reserve);
  const metadata = await provider.get("txs/" + verified.refund);
  assert.ok(Number(metadata.block_time) * 1000 > before.terms.due);
  assert.equal(book.decode(await book.find(verified.marker)).closed, true);
  return {
    policy: book.policy,
    marker: verified.marker,
    refund: verified.refund,
    reserveRefund: String(before.reserve),
    terminal: true,
    unfunded: true,
    beneficiaryVerified: true,
  };
}
