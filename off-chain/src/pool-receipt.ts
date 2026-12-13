import { strict as assert } from "node:assert";
import {
  deserializeDatum,
  resolvePaymentKeyHash,
  type NetworkInput,
  type UTxO,
} from "@meshsdk/core";
import type { ChainProvider } from "./node.js";
import { ReceivableContract } from "./receivable-contract.js";
import { ReceivablePool } from "./receivable-pool.js";
import { settleReceivable } from "./receivable-v2.js";
type Row = { stage: string; [key: string]: any };
type Raw = { constructor: number; fields: Raw[]; bytes: string; int: bigint };
type LedgerInput = {
  tx_hash: string;
  output_index: number;
  address: string;
  reference?: boolean;
  collateral?: boolean;
  amount: { unit: string; quantity: string }[];
};
const quantity = (u: UTxO, unit: string) =>
  BigInt(u.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
const inputQuantity = (u: LedgerInput, unit: string) =>
  BigInt(u.amount.find((a) => a.unit === unit)?.quantity ?? "0");
export async function verifyPoolReplay(
  provider: ChainProvider,
  inputRows: Row[],
  network: NetworkInput,
) {
  const index = inputRows.map((row) => row.stage).lastIndexOf("deployment");
  assert.ok(index >= 0, "Missing pool deployment.");
  const rows = inputRows.slice(index),
    deployment = rows[0];
  assert.ok(
    rows.some((row) => row.stage === "milestone-two-complete"),
    "Pool replay has not completed.",
  );
  const book = new ReceivableContract(
    deployment.book,
    provider,
    network,
    "receivable_market.mint",
  );
  assert.equal(book.policy, deployment.bookPolicy);
  assert.equal(book.address, deployment.bookAddress);
  const pools = (deployment.pools as Row[]).map((row) => {
    const pool = new ReceivablePool(row.deployment, provider, network);
    assert.equal(pool.policy, row.policy);
    assert.equal(pool.address, row.address);
    assert.equal(pool.currency, book.currency);
    return pool;
  });
  assert.equal(new Set(pools.map((pool) => pool.policy)).size, 2);
  const cache = new Map<
    string,
    Promise<{ outputs: UTxO[]; inputs: LedgerInput[] }>
  >();
  function transaction(hash: string) {
    assert.match(hash, /^[a-f0-9]{64}$/);
    if (!cache.has(hash))
      cache.set(
        hash,
        Promise.all([
          provider.fetchUTxOs(hash),
          provider.get("txs/" + hash + "/utxos"),
        ]).then(([outputs, body]) => ({
          outputs,
          inputs: (body.inputs as LedgerInput[]).filter(
            (i) => !i.reference && !i.collateral,
          ),
        })),
      );
    return cache.get(hash)!;
  }
  async function previous(input: LedgerInput) {
    const output = (await transaction(input.tx_hash)).outputs.find(
      (u) => u.input.outputIndex === input.output_index,
    );
    assert.ok(output, "Missing historical input.");
    return output;
  }
  function tagged(
    outputs: UTxO[],
    policy: string,
    id: string,
    role: number,
    address: string,
    amount: bigint,
  ) {
    const matches = outputs.filter((u) => {
      if (!u.output.plutusData) return false;
      const d = deserializeDatum<Raw>(u.output.plutusData);
      return (
        Number(d.constructor) === 0 &&
        d.fields.length === 3 &&
        d.fields[0].bytes === policy &&
        d.fields[1].bytes === id &&
        Number(d.fields[2].int) === role
      );
    });
    assert.equal(matches.length, amount ? 1 : 0, "Payout tag count differs.");
    if (amount) {
      assert.equal(matches[0].output.address, address);
      assert.equal(quantity(matches[0], book.currency), amount);
    }
    return matches[0];
  }
  const poolAt = (outputs: UTxO[], pool: ReceivablePool) => {
    const found = outputs.filter(
      (u) =>
        u.output.address === pool.address &&
        quantity(u, pool.policy + "504f4f4c") === 1n,
    );
    assert.equal(found.length, 1);
    return found[0];
  };
  const invoiceAt = (outputs: UTxO[], marker: string) => {
    const found = outputs.filter(
      (u) =>
        u.output.address === book.address &&
        quantity(u, book.policy + marker) === 1n,
    );
    assert.equal(found.length, 1);
    return found[0];
  };
  async function verifyDraw(hash: string) {
    const tx = await transaction(hash);
    const pool = pools.find((p) =>
      tx.inputs.some(
        (i) =>
          i.address === p.address &&
          inputQuantity(i, p.policy + "504f4f4c") === 1n,
      ),
    );
    assert.ok(pool, "Draw has no authenticated source pool.");
    const source = tx.inputs.find(
      (i) =>
        i.address === pool.address &&
        inputQuantity(i, pool.policy + "504f4f4c") === 1n,
    )!;
    const before = pool.decode(await previous(source)),
      after = pool.decode(poolAt(tx.outputs, pool));
    assert.equal(before.loan, null);
    assert.ok(after.loan);
    const loan = after.loan;
    assert.equal(loan.claim.lender, "01" + pool.policy);
    assert.equal(after.available, before.available - loan.claim.principal);
    assert.equal(after.shares, before.shares);
    assert.deepEqual(after.positions, before.positions);
    const oldInvoice = tx.inputs.find(
      (i) =>
        i.address === book.address &&
        inputQuantity(i, book.policy + loan.invoice) === 1n,
    );
    assert.ok(oldInvoice, "Missing invoice spend.");
    const accepted = book.decode(await previous(oldInvoice)),
      funded = book.decode(invoiceAt(tx.outputs, loan.invoice));
    assert.deepEqual(funded.terms, accepted.terms);
    assert.deepEqual(funded.claims, [...accepted.claims, loan.claim]);
    assert.equal(
      funded.claims.reduce((sum, c) => sum + c.principal, 0n) <=
        funded.terms.limit,
      true,
    );
    assert.equal(
      quantity(invoiceAt(tx.outputs, loan.invoice), book.currency),
      funded.paid +
        funded.reserve +
        funded.claims.reduce((sum, c) => sum + c.recourse, 0n),
    );
    tagged(
      tx.outputs,
      book.policy,
      loan.claim.id,
      0,
      deployment.actors.supplier.address,
      loan.claim.principal - loan.claim.recourse,
    );
    return {
      tx: hash,
      pool: pool.policy,
      principal: loan.claim.principal,
      marker: loan.invoice,
    };
  }
  const funded = rows.filter((row) => row.stage === "funded");
  assert.deepEqual(funded.map((row) => row.scenario).sort(), [
    "default",
    "full",
    "partial",
  ]);
  const draws = [];
  for (const row of funded) {
    const a = await verifyDraw(row.drawA),
      b = await verifyDraw(row.drawB);
    assert.notEqual(a.pool, b.pool);
    assert.equal(a.marker, row.marker);
    assert.equal(b.marker, row.marker);
    assert.equal(a.principal + b.principal, 800000n);
    draws.push(a, b);
  }
  const settlements = [];
  for (const row of rows.filter((row) => row.stage === "settlement")) {
    const closed = await transaction(row.close),
      terminal = invoiceAt(closed.outputs, row.marker),
      s = book.decode(terminal);
    assert.equal(s.closed, true);
    assert.equal(quantity(terminal, book.currency), 0n);
    assert.equal(
      resolvePaymentKeyHash(deployment.actors.supplier.address),
      s.terms.supplier,
    );
    if (row.label === "full") assert.equal(s.paid, s.terms.face);
    if (row.label === "partial")
      assert.ok(s.paid > 0n && s.paid < s.terms.face);
    if (row.label === "default") assert.equal(s.paid, 0n);
    const expected = settleReceivable(
      { face: s.terms.face, limit: s.terms.limit, claims: s.claims },
      s.paid,
      s.reserve,
    );
    tagged(
      closed.outputs,
      book.policy,
      row.marker,
      1,
      deployment.actors.supplier.address,
      expected.supplier,
    );
    tagged(
      closed.outputs,
      book.policy,
      row.marker,
      2,
      deployment.actors.buyer.address,
      expected.fee,
    );
    tagged(
      closed.outputs,
      book.policy,
      row.marker,
      4,
      deployment.actors.buyer.address,
      expected.reserve,
    );
    assert.equal(row.collections.length, s.claims.length);
    assert.equal(
      new Set(row.collections.map((item: { pool: string }) => item.pool)).size,
      s.claims.length,
    );
    for (const c of row.collections) {
      const pool = pools.find((p) => p.policy === c.pool);
      assert.ok(pool);
      const claim = s.claims.find(
        (claim) => claim.lender === "01" + pool.policy,
      );
      assert.ok(claim);
      const amount = expected.claims.find((p) => p.id === claim.id)!.paid;
      const receipt = tagged(
        closed.outputs,
        book.policy,
        claim.id,
        3,
        pool.address,
        amount,
      );
      const collected = await transaction(c.tx);
      const input = collected.inputs.find(
        (i) =>
          i.address === pool.address &&
          inputQuantity(i, pool.policy + "504f4f4c") === 1n,
      );
      assert.ok(input);
      const prior = pool.decode(await previous(input)),
        after = pool.decode(poolAt(collected.outputs, pool));
      assert.deepEqual(prior.loan, { invoice: row.marker, claim });
      assert.equal(after.loan, null);
      assert.equal(after.available, prior.available + amount);
      assert.equal(after.shares, after.available ? prior.shares : 0n);
      assert.deepEqual(after.positions, after.available ? prior.positions : []);
      if (amount)
        assert.ok(
          collected.inputs.some(
            (i) =>
              i.tx_hash === receipt.input.txHash &&
              i.output_index === receipt.input.outputIndex,
          ),
          "Collection did not consume its settlement receipt.",
        );
    }
    settlements.push({
      label: row.label,
      close: row.close,
      paid: s.paid,
      lender: expected.lender,
      lenderLoss: expected.lenderLoss,
    });
  }
  assert.equal(
    settlements.length,
    6,
    "Missing scenario, race or parallel settlement.",
  );
  assert.deepEqual(settlements.map((item) => item.label).sort(), [
    "default",
    "full",
    "parallel-0",
    "parallel-1",
    "partial",
    "race",
  ]);
  let redemptions = 0;
  const seenRedemptions = new Set<string>();
  for (const row of rows.filter(
    (row) => /-redeem-/.test(row.stage) && !row.stage.endsWith("-submitted"),
  )) {
    assert.ok(
      !seenRedemptions.has(row.tx),
      "Duplicate LP redemption transaction.",
    );
    seenRedemptions.add(row.tx);
    const tx = await transaction(row.tx);
    const pool = pools.find((p) =>
      tx.inputs.some((i) => inputQuantity(i, p.policy + "504f4f4c") === 1n),
    );
    assert.ok(pool);
    const input = tx.inputs.find(
      (i) => inputQuantity(i, pool.policy + "504f4f4c") === 1n,
    )!;
    const before = pool.decode(await previous(input)),
      after = pool.decode(poolAt(tx.outputs, pool));
    assert.equal(before.loan, null);
    assert.equal(after.loan, null);
    const burned = before.shares - after.shares;
    assert.ok(burned > 0n);
    const owner = before.positions.filter(
      (p) =>
        p.shares -
          (after.positions.find((q) => q.key === p.key)?.shares ?? 0n) ===
        burned,
    );
    assert.equal(owner.length, 1);
    const actor = Object.values(deployment.actors).find(
      (a: any) => a.key === owner[0].key,
    ) as { address: string } | undefined;
    assert.ok(actor);
    const amount = (burned * before.available) / before.shares;
    assert.equal(after.available, before.available - amount);
    assert.deepEqual(
      after.positions,
      before.positions
        .map((position) =>
          position.key === owner[0].key
            ? { ...position, shares: position.shares - burned }
            : position,
        )
        .filter((position) => position.shares > 0n),
    );
    tagged(
      tx.outputs,
      pool.policy,
      input.tx_hash,
      3 + input.output_index,
      actor.address,
      amount,
    );
    redemptions++;
  }
  assert.equal(redemptions, 15);
  const race = rows.find((row) => row.stage === "same-invoice-race-confirmed");
  assert.ok(race);
  assert.notEqual(race.winner, race.loser);
  const winner = await verifyDraw(race.winner);
  assert.equal(winner.principal, 300000n);
  const winnerTx = await transaction(race.winner);
  assert.ok(
    winnerTx.inputs.some(
      (i) =>
        i.tx_hash === race.input.txHash &&
        i.output_index === race.input.outputIndex,
    ),
  );
  const parallel = rows.find(
    (row) => row.stage === "independent-invoices-confirmed",
  );
  assert.ok(parallel);
  const parallelA = await verifyDraw(parallel.transactions[0]),
    parallelB = await verifyDraw(parallel.transactions[1]);
  assert.notEqual(parallelA.pool, parallelB.pool);
  assert.notEqual(parallelA.marker, parallelB.marker);
  for (const pool of pools) {
    const { state } = await pool.read();
    assert.equal(state.loan, null);
    assert.equal(state.available, 0n);
    assert.equal(state.shares, 0n);
  }
  const live = await provider.fetchAddressUTxOs(book.address);
  const open = live
    .filter((u) =>
      u.output.amount.some(
        (a) =>
          a.unit.startsWith(book.policy) && a.unit.length > book.policy.length,
      ),
    )
    .filter((u) => {
      const s = book.decode(u);
      return !s.closed && s.claims.length > 0;
    });
  assert.equal(open.length, 0);
  return {
    bookPolicy: book.policy,
    pools: pools.map((p) => p.policy),
    draws,
    settlements,
    redemptions,
    concurrencyVerified: true,
    openPoolLoans: 0,
    openFinancedInvoices: 0,
  };
}
