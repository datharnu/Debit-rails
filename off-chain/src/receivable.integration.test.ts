import { MeshWallet, YaciProvider, resolvePaymentKeyHash } from "@meshsdk/core";
import { it } from "vitest";
import { appendFileSync, mkdirSync } from "node:fs";
import { resolveNetwork } from "./node.js";
import { runReceivableReplay } from "./receivable-replay.js";
import assert from "node:assert/strict";
import { verifyReceivableReceipt } from "./receivable-receipt.js";
const concurrencyOnly = process.env.V2_CONCURRENCY_ONLY === "1";
it.skipIf(!process.env.INDEXER_URL || !process.env.YACI_ADMIN_URL)(
  concurrencyOnly
    ? "proves simultaneous and independent invoice races on Yaci"
    : "settles two lenders and rejects competing invoice draws on Yaci",
  async () => {
    const provider = new YaciProvider(
      process.env.INDEXER_URL!,
      process.env.YACI_ADMIN_URL!,
    );
    async function actor(funded = false) {
      const words = MeshWallet.brew();
      const wallet = new MeshWallet({
        networkId: 0,
        fetcher: provider,
        submitter: provider,
        key: {
          type: "mnemonic",
          words: Array.isArray(words) ? words : String(words).split(" "),
        },
      });
      await wallet.init();
      const address = await wallet.getChangeAddress();
      if (funded)
        for (const ada of ["10", "1000", "1000"])
          await provider.addressTopup(address, ada);
      return { wallet, address, key: resolvePaymentKeyHash(address) };
    }
    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: {
          kind: "yaci",
          url: process.env.INDEXER_URL!,
          adminUrl: process.env.YACI_ADMIN_URL!,
        },
        mnemonic: [],
      },
      provider,
    );
    mkdirSync("../evidence/v2", { recursive: true });
    const receipts = await runReceivableReplay(
      provider,
      network,
      {
        buyer: await actor(true),
        supplier: await actor(),
        lenderA: await actor(),
        lenderB: await actor(),
      },
      (row) => {
        const line = JSON.stringify(row, (_, value) =>
          typeof value === "bigint" ? String(value) : value,
        );
        appendFileSync("../evidence/v2/devnet.jsonl", line + "\n");
        console.info(line);
      },
      concurrencyOnly ? { scenarios: [] } : undefined,
    );
    for (const receipt of receipts) {
      await assert.rejects(() =>
        verifyReceivableReceipt(provider, {
          ...receipt,
          scenario: receipt.scenario === "full" ? "default" : "full",
        }),
      );
      await assert.rejects(() =>
        verifyReceivableReceipt(provider, {
          ...receipt,
          lenderA: receipt.lenderB,
        }),
      );
    }
  },
  1200000,
);
