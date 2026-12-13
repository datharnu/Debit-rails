import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  output,
  TxBuilder,
  deserializeDatum,
  type BuiltTx,
  type NetworkInput,
  type UTxO,
} from "@meshsdk/core";
import { launchSettings, settingsRefFor, chainTime } from "./settings.js";
import { waitForTx, type ChainProvider } from "./node.js";
import {
  mintTestUsd,
  pricingData,
  authorityScript,
  registration,
} from "./liquidity.js";
import {
  ReceivableContract,
  type TermsV2,
  type DeploymentV2,
} from "./receivable-contract.js";
import {
  ReceivablePool,
  type MarketPoolDeployment,
} from "./receivable-pool.js";
import { settleReceivable } from "./receivable-v2.js";
import type { Actor } from "./core-replay.js";
import { resolveScriptHash } from "@meshsdk/core";

export async function runPoolReplay(
  provider: ChainProvider,
  network: NetworkInput,
  actors: { buyer: Actor; supplier: Actor; lenderA: Actor; lenderB: Actor },
  record: (row: object) => void,
  scenarios = ["full", "partial", "default"],
  options: {
    registered?: boolean;
    existing?: {
      book: DeploymentV2;
      pools: MarketPoolDeployment[];
      references?: ({ txHash: string; outputIndex: number } | undefined)[];
      spentInputs?: { txHash: string; outputIndex: number }[];
    };
  } = {},
) {
  const spent = new Set(
    (options.existing?.spentInputs ?? []).map(
      (input) => input.txHash + "#" + input.outputIndex,
    ),
  );
  const trackActor = (actor: Actor): Actor => {
    const original = actor.wallet;
    return {
      ...actor,
      wallet: {
        getChangeAddress: async () => actor.address,
        getUtxos: async () =>
          (await provider.fetchAddressUTxOs(actor.address)).filter(
            (utxo) =>
              !spent.has(utxo.input.txHash + "#" + utxo.input.outputIndex),
          ),
        signTx: async (tx: string, partial?: boolean, full?: boolean) => {
          if (!original.signTx) throw new Error("Need a signing test wallet.");
          return original.signTx(tx, partial, full);
        },
      },
    };
  };
  const buyer = trackActor(actors.buyer),
    supplier = trackActor(actors.supplier),
    lenderA = trackActor(actors.lenderA),
    lenderB = trackActor(actors.lenderB);
  assert.equal(new Set(Object.values(actors).map((a) => a.key)).size, 4);
  const builder = new TxBuilder({ provider, network });
  const signer = (wallet: Actor["wallet"]) => ({
    signTx: async (tx: string, partial?: boolean, full?: boolean) => {
      if (!wallet.signTx) throw new Error("Need a signing test wallet.");
      return wallet.signTx(tx, partial, full);
    },
  });
  async function until(check: () => Promise<boolean>, timeout = 180000) {
    const end = Date.now() + timeout;
    while (!(await check())) {
      if (Date.now() > end) throw new Error("Pool replay indexing timeout.");
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  async function outputs(hash: string) {
    let found: UTxO[] = [];
    await until(async () => {
      try {
        found = await provider.fetchUTxOs(hash);
        return found.length > 0;
      } catch {
        return false;
      }
    });
    return found;
  }
  async function confirm(stage: string, tx: BuiltTx, signers = [buyer.wallet]) {
    await tx.sign({ signers: signers.map(signer) });
    record({
      stage: stage + "-submitted",
      tx: tx.txHash,
      signedTx: tx.signedTx,
    });
    await tx.submit();
    await waitForTx(provider, tx.txHash, undefined, 300000);
    await outputs(tx.txHash);
    for (const input of tx.inputs)
      spent.add(input.txHash + "#" + input.outputIndex);
    await until(async () => {
      for (const address of new Set(tx.inputs.map((i) => i.address))) {
        const live = await provider.fetchAddressUTxOs(address);
        if (
          live.some((u) =>
            tx.inputs.some(
              (i) =>
                i.txHash === u.input.txHash &&
                i.outputIndex === u.input.outputIndex,
            ),
          )
        )
          return false;
      }
      return true;
    });
    record({
      stage,
      tx: tx.txHash,
      unsignedBytes: tx.tx.length / 2,
      fee: tx.fee,
      exUnits: tx.exUnits,
    });
    return tx.txHash;
  }
  async function seed() {
    const rows = await provider.fetchAddressUTxOs(buyer.address);
    const found = rows.find(
      (u) =>
        !spent.has(u.input.txHash + "#" + u.input.outputIndex) &&
        u.output.amount.length === 1 &&
        BigInt(u.output.amount[0].quantity) > 6000000n,
    );
    assert.ok(found, "Missing separate seed output.");
    return found;
  }
  async function prepare() {
    await confirm(
      "prepare",
      await builder.build(
        [
          ...Array.from({ length: 12 }, () =>
            output({ address: buyer.address, value: { lovelace: 15000000n } }),
          ),
          output({
            address: supplier.address,
            value: { lovelace: 100000000n },
          }),
          output({ address: lenderA.address, value: { lovelace: 150000000n } }),
          output({ address: lenderB.address, value: { lovelace: 150000000n } }),
          ...(options.registered ? [] : [registration(buyer.key)]),
        ],
        { payer: buyer.wallet },
      ),
    );
    const money = await mintTestUsd(
      buyer.wallet,
      provider,
      network,
      await seed(),
      buyer.address,
    );
    await confirm("currency", money.tx);
    await confirm(
      "provide-capital",
      await builder.build(
        [
          output({
            address: lenderA.address,
            value: { lovelace: 10000000n, [money.unit]: 10000000n },
          }),
          output({
            address: lenderB.address,
            value: { lovelace: 10000000n, [money.unit]: 10000000n },
          }),
        ],
        { payer: buyer.wallet },
      ),
    );
    const settings = await launchSettings({
      provider,
      network,
      wallet: buyer.wallet,
      applyDelay: 60000,
    });
    await confirm("book-settings", settings.built);
    const bookSeed = await seed();
    const deployment = {
      seed: bookSeed.input,
      buyer: buyer.key,
      currency: money.policy,
      currencyName: money.name,
      treasury: buyer.key,
      settings: settingsRefFor(settings.deployment, 0),
    };
    const createdBook = new ReceivableContract(
      deployment,
      provider,
      network,
      "receivable_market.mint",
    );
    await confirm(
      "book-registry",
      await createdBook.initialize(buyer.wallet, bookSeed),
    );
    const pricing = {
      buyer: buyer.key,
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
    const credit = await launchSettings({
      provider,
      network,
      wallet: buyer.wallet,
      applyDelay: 60000,
      initialValue: pricingData(pricing),
    });
    await confirm("credit-settings", credit.built);
    const pools: ReceivablePool[] = [];
    for (let index = 0; index < 2; index++) {
      const original = await seed();
      const pool = new ReceivablePool(
        {
          seed: original.input,
          administrator: buyer.key,
          currency: money.policy,
          currencyName: money.name,
          settings: settingsRefFor(credit.deployment, 0),
          book: createdBook.policy,
          arbiter: resolveScriptHash(authorityScript(buyer.key).code, "V3"),
        },
        provider,
        network,
      );
      await confirm(
        "pool-init-" + index,
        await pool.initialize(buyer.wallet, original),
      );
      pools.push(pool);
    }
    return { book: deployment, pools: pools.map((pool) => pool.deployment) };
  }
  const pricing = {
    buyer: buyer.key,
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
  const existing = options.existing ?? (await prepare());
  const deployment = existing.book;
  assert.equal(deployment.buyer, buyer.key);
  const book = new ReceivableContract(
    deployment,
    provider,
    network,
    "receivable_market.mint",
  );
  const pools = existing.pools.map(
    (deployment) => new ReceivablePool(deployment, provider, network),
  );
  for (const pool of pools) {
    const { state } = await pool.read();
    assert.equal(state.available, 0n);
    assert.equal(state.shares, 0n);
    assert.equal(state.loan, null);
  }
  [book, ...pools].forEach(
    (contract, index) =>
      (contract.reference = options.existing?.references?.[index]),
  );
  for (const [index, contract] of [book, ...pools].entries()) {
    if (contract.reference) continue;
    const referenceHash = await confirm(
      "publish-reference-script-" + index,
      await builder.build(
        [
          output({
            address: buyer.address,
            value: { lovelace: 60000000n },
            scriptRef: contract.script,
          }),
        ],
        { payer: buyer.wallet },
      ),
    );
    contract.reference = { txHash: referenceHash, outputIndex: 0 };
  }
  record({
    stage: "deployment",
    book: deployment,
    bookPolicy: book.policy,
    bookAddress: book.address,
    pools: pools.map((pool) => ({
      deployment: pool.deployment,
      policy: pool.policy,
      address: pool.address,
      reference: pool.reference,
    })),
    bookReference: book.reference,
    pricing,
    actors: Object.fromEntries(
      Object.entries(actors).map(([name, a]) => [
        name,
        { address: a.address, key: a.key },
      ]),
    ),
  });
  const hash = (label: string) =>
    createHash("sha256")
      .update(book.policy + label)
      .digest("hex");
  const addresses = Object.fromEntries(
    Object.values(actors).map((a) => [a.key, a.address]),
  );
  for (const pool of pools) addresses["01" + pool.policy] = pool.address;
  async function invoiceAt(tx: string, terms: TermsV2) {
    const unit = book.policy + book.marker(terms);
    const found = (await outputs(tx)).find(
      (u) =>
        u.output.address === book.address &&
        u.output.amount.some((a) => a.unit === unit && a.quantity === "1"),
    );
    assert.ok(found, "Invoice output missing.");
    return found;
  }
  async function fundPools(label: string) {
    await confirm(
      label + "-deposit-a",
      await pools[0].deposit(lenderA.wallet, lenderA.address, 700000n),
      [lenderA.wallet],
    );
    await confirm(
      label + "-deposit-a-second",
      await pools[0].deposit(buyer.wallet, buyer.address, 300000n),
    );
    await confirm(
      label + "-deposit-b",
      await pools[1].deposit(lenderB.wallet, lenderB.address, 1000000n),
      [lenderB.wallet],
    );
  }
  async function redeemPools(label: string) {
    for (const [index, actor] of [lenderA, lenderB].entries()) {
      const current = await pools[index].read();
      assert.equal(current.state.loan, null);
      const shares =
        current.state.positions.find((p) => p.key === actor.key)?.shares ?? 0n;
      if (shares)
        await confirm(
          label + "-redeem-" + index,
          await pools[index].withdraw(actor.wallet, actor.address, shares),
          [actor.wallet],
        );
    }
    const residual = await pools[0].read();
    const shares =
      residual.state.positions.find((p) => p.key === buyer.key)?.shares ?? 0n;
    if (shares)
      await confirm(
        label + "-redeem-a-second",
        await pools[0].withdraw(buyer.wallet, buyer.address, shares),
      );
    for (const pool of pools) {
      const { state } = await pool.read();
      assert.equal(state.available, 0n);
      assert.equal(state.shares, 0n);
    }
  }
  async function finish(
    label: string,
    terms: TermsV2,
    invoice: UTxO,
    paid: bigint,
  ) {
    const before = book.decode(invoice);
    const expected = settleReceivable(
      { face: terms.face, limit: terms.limit, claims: before.claims },
      paid,
      before.reserve,
    );
    let current = invoice;
    let payment: string | null = null;
    if (paid) {
      payment = await confirm(
        label + "-pay",
        await book.payment(buyer.wallet, current, paid),
      );
      current = await invoiceAt(payment, terms);
    }
    if (paid !== terms.face)
      await until(
        async () => (await chainTime(provider)) > terms.due + 2000,
        900000,
      );
    const close = await confirm(
      label + "-close",
      await book.close(buyer.wallet, current, addresses),
    );
    const terminal = await invoiceAt(close, terms);
    const collections = [];
    for (const pool of pools) {
      const prior = await pool.read();
      if (!prior.state.loan || prior.state.loan.invoice !== book.marker(terms))
        continue;
      const payout = expected.claims.find(
        (c) => c.lender === "01" + pool.policy,
      )!;
      // Receipt indexing can lag transaction metadata.
      let collection: BuiltTx | undefined;
      await until(async () => {
        try {
          collection = await pool.collect(buyer.wallet, book, terminal);
          return true;
        } catch (error) {
          if (
            error instanceof Error &&
            error.message === "Pool settlement receipt not indexed yet."
          )
            return false;
          throw error;
        }
      });
      assert.ok(collection);
      const tx = await confirm(
        label + "-collect-" + pool.policy.slice(0, 6),
        collection,
      );
      const after = (await outputs(tx)).find((u) =>
        u.output.amount.some(
          (a) => a.unit === pool.policy + "504f4f4c" && a.quantity === "1",
        ),
      );
      assert.ok(after);
      assert.equal(
        pool.decode(after).available,
        prior.state.available + payout.paid,
      );
      assert.equal(pool.decode(after).loan, null);
      collections.push({
        pool: pool.policy,
        tx,
        availableBefore: prior.state.available,
        paid: payout.paid,
        availableAfter: pool.decode(after).available,
      });
    }
    record({
      stage: "settlement",
      label,
      marker: book.marker(terms),
      payment,
      close,
      expected,
      collections,
    });
    return close;
  }
  for (const scenario of scenarios) {
    await fundPools(scenario);
    const terms = {
      supplier: supplier.key,
      digest: hash(scenario),
      face: 1000000n,
      limit: 800000n,
      due:
        (await chainTime(provider)) + (network === "preprod" ? 600000 : 120000),
    };
    const acceptance = await confirm(
      scenario + "-accept",
      await book.accept(buyer.wallet, terms),
    );
    const reserve = await confirm(
      scenario + "-reserve",
      await book.payment(
        buyer.wallet,
        await invoiceAt(acceptance, terms),
        40000n,
        true,
      ),
    );
    const a = await pools[0].draw(
      lenderA.wallet,
      book,
      await invoiceAt(reserve, terms),
      500000n,
      supplier.address,
    );
    const drawA = await confirm(scenario + "-draw-a", a.tx, [
      lenderA.wallet,
      supplier.wallet,
    ]);
    await assert.rejects(() =>
      pools[0].withdraw(lenderA.wallet, lenderA.address, 1n),
    );
    const b = await pools[1].draw(
      lenderB.wallet,
      book,
      await invoiceAt(drawA, terms),
      300000n,
      supplier.address,
    );
    const drawB = await confirm(scenario + "-draw-b", b.tx, [
      lenderB.wallet,
      supplier.wallet,
    ]);
    const current = await invoiceAt(drawB, terms);
    const state = book.decode(current);
    assert.equal(
      state.claims.reduce((sum, c) => sum + c.principal, 0n),
      800000n,
    );
    record({
      stage: "funded",
      scenario,
      acceptance,
      reserve,
      drawA,
      drawB,
      claims: state.claims,
      marker: book.marker(terms),
    });
    const close = await finish(
      scenario,
      terms,
      current,
      scenario === "full" ? 1000000n : scenario === "partial" ? 600000n : 0n,
    );
    await redeemPools(scenario);
    record({ stage: "scenario-complete", scenario, close });
  }
  await fundPools("race");
  const raceTerms = {
    supplier: supplier.key,
    digest: hash("race"),
    face: 1000000n,
    limit: 300000n,
    due: (await chainTime(provider)) + 900000,
  };
  const raceAcceptance = await confirm(
    "race-accept",
    await book.accept(buyer.wallet, raceTerms),
  );
  const common = await invoiceAt(raceAcceptance, raceTerms);
  const racers = [lenderA, lenderB];
  const draws = await Promise.all(
    pools.map((pool, index) =>
      pool.draw(racers[index].wallet, book, common, 300000n, supplier.address),
    ),
  );
  await Promise.all(
    draws.map((draw, index) =>
      draw.tx.sign({
        signers: [racers[index].wallet, supplier.wallet].map(signer),
      }),
    ),
  );
  const submitted = await Promise.allSettled(
    draws.map((draw) => draw.tx.submit()),
  );
  record({
    stage: "race-submitted",
    input: common.input,
    attempted: draws.map((draw) => draw.tx.txHash),
    submissions: submitted.map((result) => result.status),
  });
  let winner = -1,
    won: UTxO | undefined;
  await until(async () => {
    for (let index = 0; index < 2; index++)
      try {
        const found = await provider.fetchUTxOs(draws[index].tx.txHash);
        const candidate = found.find((u) =>
          u.output.amount.some(
            (a) =>
              a.unit === book.policy + book.marker(raceTerms) &&
              a.quantity === "1",
          ),
        );
        if (candidate && book.decode(candidate).claims.length === 1) {
          winner = index;
          won = candidate;
          return true;
        }
      } catch {
        /* Candidate is not confirmed yet. */
      }
    return false;
  }, 300000);
  assert.ok(won);
  for (const input of draws[winner].tx.inputs)
    spent.add(input.txHash + "#" + input.outputIndex);
  const loser = 1 - winner;
  assert.equal(book.decode(won).claims[0].principal, 300000n);
  assert.equal((await pools[loser].read()).state.loan, null);
  await assert.rejects(() =>
    pools[loser].draw(
      racers[loser].wallet,
      book,
      won!,
      300000n,
      supplier.address,
    ),
  );
  record({
    stage: "same-invoice-race-confirmed",
    winner: draws[winner].tx.txHash,
    loser: draws[loser].tx.txHash,
    input: common.input,
    capacity: 300000n,
    principal: 300000n,
  });
  await finish("race", raceTerms, won, raceTerms.face);
  await redeemPools("race");
  await fundPools("parallel");
  const parallel: { terms: TermsV2; input: UTxO }[] = [];
  for (let index = 0; index < 2; index++) {
    const terms = {
      supplier: supplier.key,
      digest: hash("parallel-" + index),
      face: 1000000n,
      limit: 800000n,
      due: (await chainTime(provider)) + 900000,
    };
    const accepted = await confirm(
      "parallel-accept-" + index,
      await book.accept(buyer.wallet, terms),
    );
    parallel.push({ terms, input: await invoiceAt(accepted, terms) });
  }
  const transactions = await Promise.all(
    pools.map((pool, index) =>
      pool.draw(
        racers[index].wallet,
        book,
        parallel[index].input,
        300000n,
        supplier.address,
      ),
    ),
  );
  await Promise.all(
    transactions.map((draw, index) =>
      confirm("parallel-draw-" + index, draw.tx, [
        racers[index].wallet,
        supplier.wallet,
      ]),
    ),
  );
  record({
    stage: "independent-invoices-confirmed",
    inputs: parallel.map((item) => item.input.input),
    transactions: transactions.map((draw) => draw.tx.txHash),
  });
  for (let index = 0; index < 2; index++)
    await finish(
      "parallel-" + index,
      parallel[index].terms,
      await invoiceAt(transactions[index].tx.txHash, parallel[index].terms),
      parallel[index].terms.face,
    );
  await redeemPools("parallel");
  record({
    stage: "milestone-two-complete",
    bookPolicy: book.policy,
    pools: pools.map((pool) => pool.policy),
  });
}
