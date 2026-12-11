import assert from "node:assert/strict";
import { deserializeDatum } from "@meshsdk/core";
import type { ConStr, UTxO } from "@meshsdk/core";
import type { ChainProvider } from "./node.js";
import { scenarioCases } from "./cases.js";

export type Receipt = {
  scenario: string;
  network: string;
  acceptance: string;
  funding: string;
  repay: string | null;
  close: string;
  redemption: string;
  marker: string;
  invoicePolicy: string;
  poolPolicy: string;
  poolAddress: string;
  currency: string;
  supplier: string;
  treasury: string;
};
export async function verifyReceipt(provider: ChainProvider, row: Receipt) {
  const scenario = scenarioCases.find((s) => s.name === row.scenario);
  assert.ok(scenario, "Unknown scenario");
  const coin = (u: UTxO, unit: string) =>
    BigInt(u.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
  const query = async (hash: string) => {
    assert.match(hash, /^[a-f0-9]{64}$/);
    const outputs = await provider.fetchUTxOs(hash);
    assert.ok(
      outputs.length && outputs.every((u) => u.input.txHash === hash),
      "Missing outputs",
    );
    return outputs;
  };
  const [accept, fund, close, redeem] = await Promise.all(
    [row.acceptance, row.funding, row.close, row.redemption].map(query),
  );
  async function consumes(hash: string, input: UTxO['input']) {
    const body = await provider.get('txs/' + hash + '/utxos');
    assert.ok(Array.isArray(body.inputs) && body.inputs.some((i: {tx_hash:string;output_index:number;reference?:boolean;collateral?:boolean}) => !i.reference && !i.collateral && i.tx_hash === input.txHash && i.output_index === input.outputIndex), 'Broken receipt input lineage');
  }
  function datum(u: UTxO) {
    assert.ok(u.output.plutusData);
    return deserializeDatum<ConStr>(u.output.plutusData);
  }
  function invoice(list: UTxO[], index: number) {
    const found = list.filter(
      (u) => coin(u, row.invoicePolicy + row.marker) === 1n,
    );
    assert.equal(found.length, 1);
    assert.equal(Number(datum(found[0]).constructor), index);
    return found[0].input;
  }
  function pool(list: UTxO[]) {
    const states = list.filter(
      (u) =>
        u.output.address === row.poolAddress &&
        coin(u, row.poolPolicy + "504f4f4c") === 1n,
    );
    assert.equal(states.length, 1);
    const s = datum(states[0]).fields;
    return {
      input: states[0].input,
      available: BigInt((s[0] as { int: bigint }).int),
      reserve: BigInt((s[3] as { int: bigint }).int),
      loan: s[4] as ConStr,
      positions: (s[2] as { list: unknown[] }).list.length,
      backing: coin(states[0], row.currency),
    };
  }
  function tagged(list: UTxO[], addr: string, role: number) {
    const matches = list.filter((u) => {
      if (u.output.address !== addr || !u.output.plutusData) return false;
      const t = datum(u);
      return (
        t.fields.length === 3 &&
        (t.fields[0] as { bytes: string }).bytes === row.poolPolicy &&
        (t.fields[1] as { bytes: string }).bytes === row.marker &&
        Number((t.fields[2] as { int: bigint }).int) === role
      );
    });
    assert.ok(matches.length <= 1);
    return matches.length ? coin(matches[0], row.currency) : 0n;
  }
  await consumes(row.funding,invoice(accept, 1));
  invoice(fund, 2);
  const before = pool(fund),
    after = pool(close);
  assert.equal(before.positions, scenario.lenders);
  assert.equal(tagged(fund, row.supplier, 0), 720000n);
  assert.equal(Number(before.loan.constructor), 0);
  if (scenario.paid) {
    assert.ok(row.repay);
    const interim = pool(await query(row.repay));
    await consumes(row.repay,before.input);
    await consumes(row.close,interim.input);
    assert.equal(interim.backing - before.backing, scenario.paid);
  } else {assert.equal(row.repay, null);await consumes(row.close,before.input);}
  await consumes(row.redemption,after.input);
  assert.equal(Number(after.loan.constructor), 1);
  assert.equal(after.backing, after.available + after.reserve);
  assert.equal(pool(redeem).positions, scenario.lenders - 1);
  const actual = {
    lender: after.available - before.available,
    supplier: tagged(close, row.supplier, 1),
    fee: tagged(close, row.treasury, 2),
    reserve: after.reserve,
  };
  const expected = {
    lender: scenario.lender,
    supplier: scenario.supplier,
    fee: scenario.fee,
    reserve: scenario.reserve,
  };
  assert.deepEqual(actual, expected);
  return { scenario: row.scenario, expected, actual, close: row.close };
}
