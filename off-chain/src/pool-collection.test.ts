import { expect, it, vi } from "vitest";
import { mConStr0, serializeData, type UTxO } from "@meshsdk/core";
import { ReceivablePool } from "./receivable-pool.js";
import type { ReceivableContract } from "./receivable-contract.js";

it("collects despite unrelated malformed and mixed-asset outputs at the pool address", async () => {
  const policy = "11".repeat(28),
    currency = "22".repeat(28) + "55";
  const id = "33".repeat(32),
    invoice = "44".repeat(32);
  const claim = {
    id,
    lender: "01" + policy,
    principal: 10n,
    lenderDue: 10n,
    feeDue: 0n,
    recourse: 1n,
  };
  const build = vi.fn(async (parts) => parts);
  const pool = new ReceivablePool(
    {
      seed: { txHash: "66".repeat(32), outputIndex: 0 },
      administrator: policy,
      currency: currency.slice(0, 56),
      currencyName: "55",
      settings: { policyId: policy, tokenName: "55" },
      book: policy,
      arbiter: policy,
    },
    {} as any,
    "preprod",
  );
  const make = (index: number, datum: string, extra = false): UTxO => ({
    input: { txHash: "77".repeat(32), outputIndex: index },
    output: {
      address: pool.address,
      plutusData: datum,
      amount: [
        { unit: "lovelace", quantity: "2000000" },
        { unit: currency, quantity: "10" },
        ...(extra ? [{ unit: "88".repeat(28) + "55", quantity: "1" }] : []),
      ],
    },
  });
  const tag = serializeData(mConStr0([policy, id, 3]));
  const good = make(2, tag);
  Object.assign(pool, {
    provider: {
      fetchAddressUTxOs: async () => [make(0, "01"), make(1, tag, true), good],
    },
    builder: { build },
    read: async () => ({
      utxo: make(3, tag),
      state: {
        available: 90n,
        shares: 100n,
        positions: [],
        loan: { invoice, claim },
        frozen: false,
      },
    }),
  });
  const book = {
    policy,
    marker: () => invoice,
    decode: () => ({
      terms: { face: 100n, limit: 10n },
      claims: [claim],
      paid: 100n,
      reserve: 0n,
      closed: true,
    }),
  } as unknown as ReceivableContract;
  await expect(
    pool.collect({} as any, book, make(4, tag)),
  ).resolves.toBeDefined();
  expect(build).toHaveBeenCalledOnce();
});
