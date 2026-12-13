import assert from "node:assert/strict";
import {
  deserializeDatum,
  networkConfig,
  type NetworkInput,
  type UTxO,
  type ConStr,
} from "@meshsdk/core";
import { settingsRefFor } from "./settings.js";
import { ReceivableContract } from "./receivable-contract.js";
import { ReceivablePool } from "./receivable-pool.js";
import { decodePricingRecord } from "./liquidity.js";
import { settleReceivable } from "./receivable-v2.js";
import { price } from "./economics.js";
import type { ChainProvider } from "./node.js";
export async function verifySettingsSnapshot(
  provider: ChainProvider,
  network: NetworkInput,
  inputRows: any[],
) {
  const index = inputRows
    .map((r) => r.stage)
    .lastIndexOf("snapshot-deployment");
  assert.ok(index >= 0);
  const rows = inputRows.slice(index),
    d = rows[0];
  assert.ok(rows.some((r) => r.stage === "settings-snapshot-complete"));
  const book = new ReceivableContract(
    d.book,
    provider,
    network,
    "receivable_market.mint",
  );
  assert.equal(book.policy, d.bookPolicy);
  const pools = d.pools.map((p: any) => {
    const pool = new ReceivablePool(
      p.deployment,
      provider,
      network,
      "receivable_snapshot_pool.mint",
    );
    assert.equal(pool.policy, p.policy);
    return pool;
  });
  const ref = settingsRefFor(d.credit, 0),
    currency = book.currency;
  const row = (stage: string) => {
    const r = rows.find((r) => r.stage === stage);
    assert.ok(r, "Missing " + stage);
    return r;
  };
  const outputs = async (stage: string) => provider.fetchUTxOs(row(stage).tx);
  const coin = (u: UTxO, unit: string) =>
    BigInt(u.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
  const find = (list: UTxO[], unit: string) => {
    const found = list.filter((u) => coin(u, unit) === 1n);
    assert.equal(found.length, 1);
    return found[0];
  };
  const settings = (list: UTxO[]) =>
    deserializeDatum<any>(
      find(list, ref.policyId + ref.tokenName).output.plutusData!,
    );
  const normalize = (p: any) => ({
    ...p,
    advanceBps: BigInt(p.advanceBps),
    exposureCap: BigInt(p.exposureCap),
    recourseBps: BigInt(p.recourseBps),
    originationBps: BigInt(p.originationBps),
    spreadShareBps: BigInt(p.spreadShareBps),
    base: BigInt(p.base),
    slope1: BigInt(p.slope1),
    slope2: BigInt(p.slope2),
    optimal: BigInt(p.optimal),
  });
  const old = normalize(d.old),
    changed = normalize(d.changed);
  const proposed = settings(await outputs("propose-credit"));
  assert.deepEqual(decodePricingRecord(proposed.fields[0]), old);
  assert.deepEqual(decodePricingRecord(proposed.fields[1].fields[0]), changed);
  const applyAfter = Number(proposed.fields[2].fields[0].int);
  assert.equal(applyAfter, row("proposal-delay").applyAfter);
  const applied = settings(await outputs("apply-credit"));
  assert.deepEqual(decodePricingRecord(applied.fields[0]), changed);
  assert.equal(Number(applied.fields[1].constructor), 1);
  const sc = networkConfig(network).slotConfig;
  const posix = (slot: any) =>
    sc.zeroTime + (Number(slot) - sc.zeroSlot) * sc.slotLength;
  const proposalMetadata = await provider.get(
      "txs/" + row("propose-credit").tx,
    ),
    applyMetadata = await provider.get("txs/" + row("apply-credit").tx);
  if (network === "preprod") {
    assert.ok(
      proposalMetadata.invalid_hereafter != null,
      "Missing proposal validity metadata.",
    );
    assert.ok(
      applyMetadata.invalid_before != null,
      "Missing apply validity metadata.",
    );
  }
  if (
    proposalMetadata.invalid_hereafter != null &&
    applyMetadata.invalid_before != null
  ) {
    assert.equal(
      applyAfter,
      posix(proposalMetadata.invalid_hereafter) + d.credit.applyDelay,
    );
    assert.ok(posix(applyMetadata.invalid_before) >= applyAfter);
  }
  for (const [index, stage, p] of [
    [0, "draw-old-current", old],
    [1, "draw-new-current", changed],
  ] as const) {
    const out = await outputs(stage),
      pool = pools[index],
      state = pool.decode(find(out, pool.policy + "504f4f4c"));
    assert.ok(state.loan);
    assert.deepEqual(state.loan.appliedParameters, p);
    const invoice = book.decode(find(out, book.policy + state.loan.invoice));
    assert.deepEqual(invoice.claims[index], state.loan.claim);
    assert.equal(state.available, 1000000n - state.loan.claim.principal);
    if (network === "preprod") {
      const metadata = await provider.get("txs/" + row(stage).tx);
      assert.ok(Number.isSafeInteger(metadata.block_time));
      assert.equal(state.loan.claim.principal, index === 0 ? 500000n : 300000n);
      const quote = price(
        invoice.terms.face,
        state.loan.claim.principal,
        1000000n,
        metadata.block_time * 1000,
        invoice.terms.due,
        p,
        { partial: true },
      );
      assert.equal(state.loan.claim.feeDue, quote.feeDue);
      assert.equal(state.loan.claim.lenderDue, quote.lenderDue);
      assert.equal(state.loan.claim.recourse, quote.recourse);
      if (index === 0)
        assert.ok(
          metadata.block_time * 1000 < applyAfter,
          "Old-settings draw must confirm before the delay boundary.",
        );
      else
        assert.ok(
          metadata.block_time * 1000 >= applyAfter,
          "New-settings draw must confirm after the delay boundary.",
        );
    }
    const body = await provider.get("txs/" + row(stage).tx + "/utxos");
    const settingsInput = body.inputs.find(
      (i: any) =>
        i.reference &&
        i.amount.some((a: any) => a.unit === ref.policyId + ref.tokenName),
    );
    if (network === "preprod")
      assert.ok(
        settingsInput,
        "Missing authenticated Settings reference input.",
      );
    if (settingsInput) {
      assert.equal(
        settingsInput.tx_hash,
        row(index === 0 ? "propose-credit" : "apply-credit").tx,
      );
      const historical = await provider.fetchUTxOs(settingsInput.tx_hash);
      const raw = deserializeDatum<any>(
        historical.find(
          (u) => u.input.outputIndex === settingsInput.output_index,
        )!.output.plutusData!,
      );
      assert.deepEqual(decodePricingRecord(raw.fields[0]), p);
    }
    const collected = await provider.get(
      "txs/" + row("collect-" + index).tx + "/utxos",
    );
    const poolInput = collected.inputs.find(
      (i: any) =>
        !i.reference &&
        i.amount.some((a: any) => a.unit === pool.policy + "504f4f4c"),
    );
    assert.ok(poolInput);
    const historical = await provider.fetchUTxOs(poolInput.tx_hash);
    assert.deepEqual(
      pool.decode(
        historical.find((u) => u.input.outputIndex === poolInput.output_index)!,
      ).loan,
      state.loan,
    );
  }
  const marker = row("snapshot-terms").marker,
    closed = await outputs("close"),
    terminal = book.decode(find(closed, book.policy + marker));
  assert.equal(terminal.closed, true);
  assert.equal(terminal.paid, terminal.terms.face);
  const expected = settleReceivable(
    {
      face: terminal.terms.face,
      limit: terminal.terms.limit,
      claims: terminal.claims,
    },
    terminal.paid,
    terminal.reserve,
  );
  for (const [index, pool] of pools.entries()) {
    const collected = pool.decode(
      find(await outputs("collect-" + index), pool.policy + "504f4f4c"),
    );
    assert.equal(collected.loan, null);
    assert.equal(
      collected.available,
      1000000n - terminal.claims[index].principal + expected.claims[index].paid,
    );
    const redeemed = pool.decode(
      find(await outputs("redeem-" + index), pool.policy + "504f4f4c"),
    );
    assert.equal(redeemed.available, 0n);
    assert.equal(redeemed.shares, 0n);
    const live = (await pool.read()).state;
    assert.equal(live.loan, null);
    assert.equal(live.available, 0n);
    assert.equal(live.shares, 0n);
  }
  return {
    bookPolicy: book.policy,
    pools: pools.map((p: ReceivablePool) => p.policy),
    applyAfter,
    proposedValuesInactive: true,
    activatedValuesAppliedToNewDraw: true,
    existingSnapshotUnchanged: true,
    settled: true,
    redemptions: 2,
    openLoans: 0,
    referenceLineageCheck:
      network === "preprod"
        ? "Required exact proposed/applied Settings reference lineage and proposal/apply validity metadata."
        : "Checks provider reference-input metadata when exposed; local provider may omit it. Validator authenticates the pinned Settings NFT.",
  };
}
