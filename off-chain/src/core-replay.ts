import { creditSettings as manageCreditSettings } from "./credit-settings.js";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  deserializeDatum,
  output,
  resolvePaymentKeyHash,
  resolveScriptHash,
  TxBuilder,
} from "@meshsdk/core";
import type { BuiltTx, ConStr, NetworkInput, TxWallet } from "@meshsdk/core";
import type { ChainProvider } from "./node.js";
import { waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings, settingsRefFor } from "./settings.js";
import { InvoiceBook, invoiceMarker } from "./invoice.js";
import {
  authorityScript,
  LiquidityVault,
  mintTestUsd,
  pricingData,
  registration,
} from "./liquidity.js";
import { verifyReceipt } from "./receipt.js";
import { scenarioCases } from "./cases.js";

export type Actor = { wallet: TxWallet; address: string; key: string };
type Actors = { buyer: Actor; supplier: Actor; lender: Actor };
export async function runCore(
  provider: ChainProvider,
  network: NetworkInput,
  actors: Actors,
  publicNet: boolean,
  record: (value: object) => void,
  registered = false,
) {
  const { buyer, supplier, lender } = actors;
  if (new Set([buyer.key, supplier.key, lender.key]).size !== 3)
    throw new Error("Use three distinct test payment credentials.");
  const builder = new TxBuilder({ provider, network });
  async function confirm(stage: string, tx: BuiltTx) {
    if (publicNet) console.log("Submitting on Preprod", stage, tx.txHash);
    await tx.sign();
    await tx.submit();
    await waitForTx(provider, tx.txHash, undefined, 300000);
    if (publicNet) {
      // A provider can index a transaction before its address index catches up.
      // Wait until none of the wallet inputs it consumed are offered again.
      const spent = new Set(tx.inputs.map(i => i.txHash + "#" + i.outputIndex));
      const changedAddresses = new Set(tx.inputs.map(input => input.address));
      for (const output of tx.outputs) changedAddresses.add(output.address);
      const deadline = Date.now() + 120_000;
      for (const address of changedAddresses) {
        const created = tx.outputs.filter(output => output.address === address);
        while (true) {
          const live = await provider.fetchAddressUTxOs(address);
          if (!live.some(u => spent.has(u.input.txHash + "#" + u.input.outputIndex)) &&
              created.every(output => live.some(u => u.input.txHash === tx.txHash &&
                u.input.outputIndex === output.outputIndex))) break;
          if (Date.now() >= deadline) throw new Error("Preprod address index did not catch up.");
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
    }
    record({ stage, hash: tx.txHash });
    return tx.txHash;
  }
  async function seed() {
    const utxos = await provider.fetchAddressUTxOs(buyer.address);
    const clean = utxos.find(
      (u) =>
        u.output.amount.every((a) => a.unit === "lovelace") &&
        BigInt(u.output.amount[0].quantity) > 6_000_000n,
    );
    if (!clean)
      throw new Error("Need a separate test ADA seed UTxO above 6 ADA.");
    return clean;
  }
  const auth = authorityScript(buyer.key);
  const arbiter = resolveScriptHash(auth.code, auth.version);
  const prepared = await builder.build(
    [
      ...(registered ? [] : [registration(buyer.key)]),
      ...Array.from({ length: 12 }, () =>
        output({ address: buyer.address, value: { lovelace: 12_000_000n } }),
      ),
    ],
    { payer: buyer.wallet },
  );
  await confirm("register-arbiter-and-prepare-seeds", prepared);
  const money = await mintTestUsd(
    buyer.wallet,
    provider,
    network,
    await seed(),
    buyer.address,
  );
  await confirm("mint-test-usd", money.tx);
  await confirm(
    "provide-fixture-balances",
    await builder.build(
      [
        output({
          address: lender.address,
          value: { lovelace: 20_000_000n, [money.unit]: 5_000_000n },
        }),
        output({ address: lender.address, value: { lovelace: 12_000_000n } }),
        output({ address: supplier.address, value: { lovelace: 45_000_000n } }),
        output({ address: supplier.address, value: { lovelace: 12_000_000n } }),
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
  const book = new InvoiceBook(
    {
      seed: bookSeed.input,
      administrator: buyer.key,
      buyer: buyer.key,
      settings: settingsRefFor(settings.deployment, 0),
    },
    provider,
    network,
  );
  await confirm(
    "invoice-registry",
    await book.initialize(buyer.wallet, bookSeed),
  );
  const config = {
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
  const creditSettings = await launchSettings({
    provider,
    network,
    wallet: buyer.wallet,
    applyDelay: publicNet ? 60000 : 5000,
    initialValue: pricingData({ ...config, exposureCap: 900000n }),
  });
  await confirm("credit-settings", creditSettings.built);
  const manage = () =>
    manageCreditSettings(
      provider,
      network,
      buyer.wallet,
      creditSettings.deployment,
    );
  const proposal = await (
    await manage()
  ).propose(config, publicNet ? 120000 : 15000);
  await confirm("propose-exposure-cap", proposal.tx);
  await waitUntil(provider, proposal.after + 1000);
  await confirm("apply-exposure-cap", await (await manage()).apply());
  for (const scenario of scenarioCases) {
    const poolSeed = await seed();
    const pool = new LiquidityVault(
      {
        seed: poolSeed.input,
        administrator: buyer.key,
        currencyPolicy: money.policy,
        currencyName: money.name,
        settings: settingsRefFor(creditSettings.deployment, 0),
        book: book.policy,
        arbiter,
        treasury: buyer.key,
      },
      provider,
      network,
    );
    await confirm(
      "open-" + scenario.name,
      await pool.initialize(buyer.wallet, poolSeed),
    );
    await confirm(
      "reserve-" + scenario.name,
      await pool.reserve(buyer.wallet, 20000n),
    );
    await confirm(
      "deposit-" + scenario.name,
      await pool.deposit(
        lender.wallet,
        lender.address,
        scenario.lenders === 1 ? 1_000_000n : 500_000n,
      ),
    );
    if (scenario.lenders === 2)
      await confirm(
        "second-deposit-" + scenario.name,
        await pool.deposit(buyer.wallet, buyer.address, 500_000n),
      );
    if (scenario.name === "full") {
      await confirm(
        "arbiter-freeze",
        await pool.freeze(buyer.wallet, buyer.key),
      );
      assert.equal((await pool.read()).state.frozen, true);
      await confirm("admin-resume", await pool.resume(buyer.wallet));
    }
    const dueAt = (await chainTime(provider)) + (publicNet ? 600_000 : 35_000);
    const terms = {
      buyer: buyer.key,
      supplier: supplier.key,
      financier: pool.policy,
      payableDigest: createHash("sha256")
        .update(book.policy + scenario.name)
        .digest("hex"),
      face: 1_000_000n,
      advance: 800_000n,
      dueAt,
    };
    const acceptance = await confirm(
      "accept-" + scenario.name,
      await book.accept(buyer.wallet, terms),
    );
    const funding = await confirm(
      "fund-" + scenario.name,
      await pool.draw(supplier.wallet, book, terms, supplier.address),
    );
    const funded = (await pool.read()).state;
    assert.equal(funded.loan?.quote.rate, 800n);
    assert.equal(funded.positions.length, scenario.lenders);
    const repay = scenario.paid
      ? await confirm(
          "pay-" + scenario.name,
          await pool.pay(buyer.wallet, scenario.paid),
        )
      : null;
    if (scenario.paid !== terms.face)
      await waitUntil(provider, dueAt + 1000, 900000);
    const close = await confirm(
      "close-" + scenario.name,
      await pool.close(buyer.wallet, supplier.address, buyer.address),
    );
    const after = (await pool.read()).state;
    const outputs = await provider.fetchUTxOs(close);
    function tagged(address: string, role: number) {
      const matches = outputs.filter((o) => {
        if (o.output.address !== address || !o.output.plutusData) return false;
        const t = deserializeDatum<ConStr>(o.output.plutusData);
        return (
          t.fields.length === 3 &&
          (t.fields[0] as { bytes: string }).bytes === pool.policy &&
          (t.fields[1] as { bytes: string }).bytes === invoiceMarker(terms) &&
          Number((t.fields[2] as { int: bigint }).int) === role
        );
      });
      assert.ok(matches.length <= 1);
      return BigInt(
        matches[0]?.output.amount.find((a) => a.unit === money.unit)
          ?.quantity ?? "0",
      );
    }
    const actual = {
      lender: after.available - funded.available,
      supplier: tagged(supplier.address, 1),
      fee: tagged(buyer.address, 2),
      reserve: after.reserve,
    };
    const expected = {
      lender: scenario.lender,
      supplier: scenario.supplier,
      fee: scenario.fee,
      reserve: scenario.reserve,
    };
    assert.deepEqual(actual, expected);
    assert.equal(after.loan, null);
    const redemption = await confirm(
      "redeem-" + scenario.name,
      await pool.withdraw(
        lender.wallet,
        lender.address,
        scenario.lenders === 1 ? 1000000n : 500000n,
      ),
    );
    const receipt = {
      marker: invoiceMarker(terms),
      scenario: scenario.name,
      network: publicNet ? "cardano-preprod" : "local-devnet",
      expected,
      actual,
      terms,
      acceptance,
      funding,
      repay,
      close,
      redemption,
      invoicePolicy: book.policy,
      invoiceAddress: book.address,
      poolPolicy: pool.policy,
      poolAddress: pool.address,
      currency: money.unit,
      book: book.deployment,
      pool: pool.deployment,
      supplier: supplier.address,
      treasury: buyer.address,
    };
    await verifyReceipt(provider, receipt);
    record(receipt);
  }
}
