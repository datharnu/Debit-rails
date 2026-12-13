import assert from "node:assert/strict";
import { rejectEarlySettingsApply } from "./settings-delay-check.js";
import { createHash } from "node:crypto";
import { applyParts } from "@contracts-library/meshjs";
import {
  TxBuilder,
  output,
  deserializeDatum,
  type ConStr,
  type BuiltTx,
  type NetworkInput,
  type UTxO,
} from "@meshsdk/core";
import {
  launchSettings,
  settingsRefFor,
  settingsScriptFor,
  chainTime,
} from "./settings.js";
import { creditSettings } from "./credit-settings.js";
import {
  mintTestUsd,
  pricingData,
  authorityScript,
  decodePricingRecord,
} from "./liquidity.js";
import { resolveScriptHash } from "@meshsdk/core";
import { ReceivableContract } from "./receivable-contract.js";
import { ReceivablePool } from "./receivable-pool.js";
import { findSettingsUtxo } from "./contract.js";
import { waitForTx, type ChainProvider } from "./node.js";
import type { Actor } from "./core-replay.js";

export async function runSettingsSnapshotReplay(
  provider: ChainProvider,
  network: NetworkInput,
  actor: Actor,
  record: (row: any) => void,
  protectedInputs: { txHash: string; outputIndex: number }[] = [],
  prepared?: string,
  confirmedCurrency?: string,
  existing?: {
    protocol: import("./settings.js").SettingsDeployment;
    book: import("./receivable-contract.js").DeploymentV2;
    spentInputs: { txHash: string; outputIndex: number }[];
  },
) {
  const spent = new Set<string>(
    [...protectedInputs, ...(existing?.spentInputs ?? [])].map(
      (i) => i.txHash + "#" + i.outputIndex,
    ),
  );
  const wallet = {
    getChangeAddress: async () => actor.address,
    getUtxos: async () =>
      (await provider.fetchAddressUTxOs(actor.address)).filter(
        (u) =>
          !u.output.scriptRef &&
          !spent.has(u.input.txHash + "#" + u.input.outputIndex),
      ),
    signTx: (tx: string, partial?: boolean, full?: boolean) =>
      actor.wallet.signTx!(tx, partial, full),
  };
  const builder = new TxBuilder({ provider, network });
  async function confirm(stage: string, tx: BuiltTx) {
    await tx.sign({ signers: [{ signTx: wallet.signTx }] });
    record({
      stage: stage + "-submitted",
      tx: tx.txHash,
      signedTx: tx.signedTx,
    });
    await tx.submit();
    await waitForTx(provider, tx.txHash, undefined, 300000);
    tx.inputs.forEach((i) => spent.add(i.txHash + "#" + i.outputIndex));
    let outputs: UTxO[] = [];
    for (let i = 0; i < 120; i++) {
      try {
        outputs = await provider.fetchUTxOs(tx.txHash);
        if (outputs.length) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 2000));
    }
    assert.ok(outputs.length);
    record({
      stage,
      tx: tx.txHash,
      unsignedBytes: tx.tx.length / 2,
      fee: tx.fee,
      exUnits: tx.exUnits,
    });
    return outputs;
  }
  async function seed() {
    const u = (await wallet.getUtxos()).find(
      (u) =>
        u.output.amount.length === 1 &&
        BigInt(u.output.amount[0].quantity) > 6000000n,
    );
    assert.ok(u);
    return u;
  }
  if (prepared) {
    const history = await provider.get("txs/" + prepared + "/utxos");
    for (const input of history.inputs.filter(
      (i: any) => !i.reference && !i.collateral,
    ))
      spent.add(input.tx_hash + "#" + input.output_index);
    assert.ok((await provider.fetchUTxOs(prepared)).length);
    record({ stage: "prepare-recovered", tx: prepared });
  } else
    await confirm(
      "prepare",
      await builder.build(
        Array.from({ length: 10 }, () =>
          output({ address: actor.address, value: { lovelace: 20000000n } }),
        ),
        { payer: wallet },
      ),
    );
  const money = await (async () => {
    if (confirmedCurrency) {
      const history = await provider.get("txs/" + confirmedCurrency + "/utxos");
      for (const input of history.inputs.filter(
        (i: any) => !i.reference && !i.collateral,
      ))
        spent.add(input.tx_hash + "#" + input.output_index);
      const outputs = await provider.fetchUTxOs(confirmedCurrency);
      const assets = outputs
        .flatMap((u) => u.output.amount)
        .filter(
          (a) => a.unit.endsWith("544553545f555344") && a.unit.length === 72,
        );
      const units = [...new Set(assets.map((a) => a.unit))];
      assert.equal(units.length, 1);
      const unit = units[0];
      record({ stage: "currency-recovered", tx: confirmedCurrency, unit });
      return { policy: unit.slice(0, 56), name: unit.slice(56), unit };
    }
    const money = await mintTestUsd(
      wallet,
      provider,
      network,
      await seed(),
      actor.address,
    );
    await confirm("currency", money.tx);
    return money;
  })();
  const protocol = existing
    ? { deployment: existing.protocol, built: undefined }
    : await launchSettings({
        provider,
        network,
        wallet,
        applyDelay: 60000,
      });
  if (protocol.built) await confirm("protocol-settings", protocol.built);
  const bookSeed = existing ? undefined : await seed(),
    book = new ReceivableContract(
      existing?.book ?? {
        seed: bookSeed!.input,
        buyer: actor.key,
        currency: money.policy,
        currencyName: money.name,
        treasury: actor.key,
        settings: settingsRefFor(protocol.deployment, 0),
      },
      provider,
      network,
      "receivable_market.mint",
    );
  if (bookSeed)
    await confirm("registry", await book.initialize(wallet, bookSeed));
  const old = {
    buyer: actor.key,
    paused: false,
    advanceBps: 8000n,
    exposureCap: 800000n,
    recourseBps: 1000n,
    originationBps: 100n,
    spreadShareBps: 2000n,
    base: 200n,
    slope1: 600n,
    slope2: 1500n,
    optimal: 8000n,
  };
  const changed = { ...old, exposureCap: 300000n, originationBps: 200n };
  const delay = network === "preprod" ? 240000 : 15000;
  const credit = await launchSettings({
    provider,
    network,
    wallet,
    applyDelay: delay,
    initialValue: pricingData(old),
  });
  await confirm("credit-settings", credit.built);
  const pools: ReceivablePool[] = [];
  for (let index = 0; index < 2; index++) {
    const input = await seed();
    const pool = new ReceivablePool(
      {
        seed: input.input,
        administrator: actor.key,
        currency: money.policy,
        currencyName: money.name,
        settings: settingsRefFor(credit.deployment, 0),
        book: book.policy,
        arbiter: resolveScriptHash(authorityScript(actor.key).code, "V3"),
      },
      provider,
      network,
      "receivable_snapshot_pool.mint",
    );
    await confirm("pool-" + index, await pool.initialize(wallet, input));
    pools.push(pool);
  }
  for (const [index, contract] of [book, ...pools].entries()) {
    const out = await confirm(
      "reference-" + index,
      await builder.build(
        [
          output({
            address: contract.address,
            value: { lovelace: 60000000n },
            scriptRef: contract.script,
          }),
        ],
        { payer: wallet },
      ),
    );
    contract.reference = out.find(
      (u) => u.output.address === contract.address,
    )!.input;
  }
  record({
    stage: "snapshot-deployment",
    book: book.deployment,
    bookPolicy: book.policy,
    bookReference: book.reference,
    credit: credit.deployment,
    pools: pools.map((p) => ({
      deployment: p.deployment,
      policy: p.policy,
      reference: p.reference,
    })),
    actor: { address: actor.address, key: actor.key },
    old,
    changed,
  });
  for (const [index, pool] of pools.entries())
    await confirm(
      "deposit-" + index,
      await pool.deposit(wallet, actor.address, 1000000n),
    );
  const terms = {
    supplier: actor.key,
    digest: createHash("sha256")
      .update(book.policy + "settings-proof")
      .digest("hex"),
    face: 1000000n,
    limit: 800000n,
    due: (await chainTime(provider)) + 3600000,
  };
  record({ stage: "snapshot-terms", terms, marker: book.marker(terms) });
  let outputs = await confirm("accept", await book.accept(wallet, terms));
  let invoice = outputs.find((u) =>
    u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
  )!;
  const proposal = await (
    await creditSettings(provider, network, wallet, credit.deployment)
  ).propose(changed, network === "preprod" ? 120000 : 10000);
  await confirm("propose-credit", proposal.tx);
  record({ stage: "proposal-delay", applyAfter: proposal.after });
  const settings = await findSettingsUtxo(
    provider,
    settingsRefFor(credit.deployment, 0),
  );
  assert.ok(settings?.output.plutusData);
  const [current, next, when] = deserializeDatum<ConStr>(
    settings.output.plutusData,
  ).fields as ConStr[];
  const datum = {
    current: pricingData(old),
    next: pricingData(changed),
    nextApply: proposal.after,
  };
  assert.deepEqual(decodePricingRecord(current), old);
  assert.ok(
    (await chainTime(provider)) < proposal.after,
    "Need actual pre-delay proof.",
  );
  assert.throws(() =>
    applyParts({
      script: settingsScriptFor(credit.deployment),
      settingsUtxo: settings,
      datum,
      validFrom: proposal.after - 1000,
      applyAuth: { kind: "key", hash: actor.key },
    }),
  );
  const early = await rejectEarlySettingsApply(
    provider,
    network,
    wallet,
    credit.deployment,
    settings,
    proposal.after,
    pricingData(changed),
  );
  record({ stage: "early-apply-validator-refused", ...early });
  const first = await pools[0].draw(
    wallet,
    book,
    invoice,
    500000n,
    actor.address,
  );
  outputs = await confirm("draw-old-current", first.tx);
  invoice = outputs.find((u) =>
    u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
  )!;
  const prior = (await pools[0].read()).state;
  assert.deepEqual(prior.loan?.appliedParameters, old);
  record({
    stage: "old-snapshot",
    claim: first.claim,
    parameters: prior.loan!.appliedParameters,
  });
  while ((await chainTime(provider)) < proposal.after + 2000)
    await new Promise((r) => setTimeout(r, 2000));
  await confirm(
    "apply-credit",
    await (
      await creditSettings(provider, network, wallet, credit.deployment)
    ).apply(),
  );
  await assert.rejects(
    () => pools[1].draw(wallet, book, invoice, 500000n, actor.address),
    /Advance exceeds cash, exposure cap or buyer tier\./,
  );
  record({
    stage: "new-cap-builder-refused",
    principal: "500000",
    newCap: "300000",
    category: "builder refusal; not submitted",
  });
  const second = await pools[1].draw(
    wallet,
    book,
    invoice,
    300000n,
    actor.address,
  );
  outputs = await confirm("draw-new-current", second.tx);
  invoice = outputs.find((u) =>
    u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
  )!;
  assert.deepEqual((await pools[0].read()).state, prior);
  assert.deepEqual(
    (await pools[1].read()).state.loan?.appliedParameters,
    changed,
  );
  record({
    stage: "new-snapshot",
    claim: second.claim,
    parameters: changed,
    oldSnapshotUnchanged: true,
  });
  outputs = await confirm(
    "repay",
    await book.payment(wallet, invoice, 1000000n),
  );
  invoice = outputs.find((u) =>
    u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
  )!;
  const addresses: Record<string, string> = { [actor.key]: actor.address };
  pools.forEach((p) => (addresses["01" + p.policy] = p.address));
  outputs = await confirm(
    "close",
    await book.close(wallet, invoice, addresses),
  );
  const terminal = outputs.find((u) =>
    u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
  )!;
  for (const [index, pool] of pools.entries()) {
    await confirm(
      "collect-" + index,
      await pool.collect(wallet, book, terminal),
    );
    const state = (await pool.read()).state;
    await confirm(
      "redeem-" + index,
      await pool.withdraw(wallet, actor.address, state.shares),
    );
    assert.equal((await pool.read()).state.available, 0n);
  }
  record({
    stage: "settings-snapshot-complete",
    bookPolicy: book.policy,
    pools: pools.map((p) => p.policy),
    marker: book.marker(terms),
    oldSnapshotUnchanged: true,
  });
}
