import assert from "node:assert/strict";
import { deserializeDatum, resolvePaymentKeyHash } from "@meshsdk/core";
import type { UTxO } from "@meshsdk/core";
import type { ChainProvider } from "./node.js";
import { settleReceivable, type FinancingClaim } from "./receivable-v2.js";
export type ReceiptV2 = {
  scenario: string;
  acceptance: string;
  drawA: string;
  funding: string;
  payment: string | null;
  close: string;
  marker: string;
  policy: string;
  address: string;
  currency: string;
  supplier: string;
  treasury: string;
  lenderA: string;
  lenderB: string;
};
type Raw = {
  constructor: number;
  fields: Raw[];
  int: bigint;
  bytes: string;
  list: Raw[];
};
const datum = (u: UTxO) => deserializeDatum<Raw>(u.output.plutusData!);
const quantity = (u: UTxO, unit: string) =>
  BigInt(u.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
export async function verifyReceivableReceipt(
  provider: Pick<ChainProvider, "fetchUTxOs" | "get">,
  row: ReceiptV2,
) {
  const unit = row.policy + row.marker;
  const query = async (hash: string) => {
    assert.match(hash, /^[a-f0-9]{64}$/);
    const outputs = await provider.fetchUTxOs(hash);
    const invoices = outputs.filter(
      (u) => quantity(u, unit) === 1n && u.output.address === row.address,
    );
    assert.equal(invoices.length, 1);
    assert.equal(Number(datum(invoices[0]).constructor), 1);
    return { outputs, invoice: invoices[0], raw: datum(invoices[0]).fields };
  };
  async function consumes(hash: string, input: UTxO) {
    const tx = await provider.get("txs/" + hash + "/utxos");
    assert.ok(
      tx.inputs.some(
        (i: {
          tx_hash: string;
          output_index: number;
          reference?: boolean;
          collateral?: boolean;
        }) =>
          !i.reference &&
          !i.collateral &&
          i.tx_hash === input.input.txHash &&
          i.output_index === input.input.outputIndex,
      ),
    );
  }
  const accepted = await query(row.acceptance);
  const first = await query(row.drawA);
  const funded = await query(row.funding);
  const closed = await query(row.close);
  const claims = (fields: Raw[]) =>
    fields[1].list.map((c) => ({
      id: c.fields[0].bytes,
      lender: c.fields[1].bytes,
      principal: BigInt(c.fields[2].int),
      lenderDue: BigInt(c.fields[3].int),
      feeDue: BigInt(c.fields[4].int),
      recourse: BigInt(c.fields[5].int),
    }));
  assert.equal(claims(accepted.raw).length, 0);
  const all = claims(funded.raw);
  assert.equal(all.length, 2);
  async function verifyCapital(
    hash: string,
    lender: string,
    principal: bigint,
  ) {
    const transaction = await provider.get("txs/" + hash + "/utxos");
    type Entry = {
      address: string;
      reference?: boolean;
      collateral?: boolean;
      amount: { unit: string; quantity: string }[];
    };
    const total = (entries: Entry[]) =>
      entries
        .filter(
          (entry) =>
            entry.address === lender && !entry.reference && !entry.collateral,
        )
        .reduce(
          (sum, entry) =>
            sum +
            BigInt(
              entry.amount.find((asset) => asset.unit === row.currency)
                ?.quantity ?? "0",
            ),
          0n,
        );
    assert.equal(
      total(transaction.inputs) - total(transaction.outputs),
      principal,
    );
  }
  await verifyCapital(row.drawA, row.lenderA, all[0].principal);
  await verifyCapital(row.funding, row.lenderB, all[1].principal);
  assert.deepEqual(claims(first.raw), all.slice(0, 1));
  assert.deepEqual(claims(closed.raw), all);
  // Reserve funding may precede the first draw. Authenticate its immediate predecessor below.
  const firstInputs = await provider.get("txs/" + row.drawA + "/utxos");
  const predecessor = firstInputs.inputs.find(
    (i: { address: string; reference?: boolean; collateral?: boolean }) =>
      i.address === row.address && !i.reference && !i.collateral,
  );
  assert.ok(predecessor);
  const reserved = await query(predecessor.tx_hash);
  await consumes(predecessor.tx_hash, accepted.invoice);
  await consumes(row.drawA, reserved.invoice);
  await consumes(row.funding, first.invoice);
  let before = funded;
  if (row.payment) {
    before = await query(row.payment);
    await consumes(row.payment, funded.invoice);
  }
  await consumes(row.close, before.invoice);
  const terms = funded.raw[0].fields;
  for (const item of [first, before, closed])
    assert.deepEqual(item.raw[0], funded.raw[0]);
  assert.deepEqual(accepted.raw[0], funded.raw[0]);
  assert.equal(Number(closed.raw[4].constructor), 1);
  assert.equal(quantity(closed.invoice, row.currency), 0n);
  const state = {
    face: BigInt(terms[2].int),
    limit: BigInt(terms[3].int),
    claims: all,
  };
  const paid = BigInt(before.raw[2].int),
    reserve = BigInt(before.raw[3].int);
  assert.ok(
    (row.scenario === "full" && paid === state.face) ||
      (row.scenario === "partial" && paid > 0n && paid < state.face) ||
      (row.scenario === "default" && paid === 0n),
    "Scenario label differs from confirmed repayment.",
  );
  assert.equal(
    quantity(before.invoice, row.currency),
    paid + reserve + all.reduce((sum, c) => sum + c.recourse, 0n),
  );
  const expected = settleReceivable(state, paid, reserve);
  function tagged(
    outputs: UTxO[],
    id: string,
    role: number,
    address: string,
    amount: bigint,
  ) {
    const found = outputs.filter((u) => {
      if (!u.output.plutusData) return false;
      const d = datum(u);
      return (
        Number(d.constructor) === 0 &&
        d.fields.length === 3 &&
        d.fields[0].bytes === row.policy &&
        d.fields[1].bytes === id &&
        Number(d.fields[2].int) === role
      );
    });
    assert.equal(found.length, amount ? 1 : 0);
    if (amount) {
      assert.equal(found[0].output.address, address);
      assert.equal(quantity(found[0], row.currency), amount);
    }
  }
  const addresses = [row.lenderA, row.lenderB];
  expected.claims.forEach((claim, index) => {
    assert.equal(resolvePaymentKeyHash(addresses[index]), claim.lender);
    tagged(closed.outputs, claim.id, 3, addresses[index], claim.paid);
  });
  assert.equal(resolvePaymentKeyHash(row.supplier), terms[0].bytes);
  tagged(
    first.outputs,
    all[0].id,
    0,
    row.supplier,
    all[0].principal - all[0].recourse,
  );
  tagged(
    funded.outputs,
    all[1].id,
    0,
    row.supplier,
    all[1].principal - all[1].recourse,
  );
  tagged(closed.outputs, row.marker, 1, row.supplier, expected.supplier);
  tagged(closed.outputs, row.marker, 2, row.treasury, expected.fee);
  tagged(closed.outputs, row.marker, 4, row.treasury, expected.reserve);
  return { scenario: row.scenario, close: row.close, paid, ...expected };
}
