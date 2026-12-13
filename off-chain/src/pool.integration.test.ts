import { MeshWallet, YaciProvider, resolvePaymentKeyHash } from "@meshsdk/core";
import { it } from "vitest";
import { appendFileSync, mkdirSync } from "node:fs";
import { resolveNetwork } from "./node.js";
import { runPoolReplay } from "./pool-replay.js";
it.skipIf(!process.env.INDEXER_URL || !process.env.YACI_ADMIN_URL)(
  "funds one invoice from two pools, collects and redeems, and proves capacity races",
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
    mkdirSync("../evidence/milestone-2", { recursive: true });
    await runPoolReplay(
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
        appendFileSync(
          process.env.POOL_EVIDENCE ?? "../evidence/milestone-2/devnet.jsonl",
          line + "\n",
        );
        console.info(
          JSON.stringify({ ...row, signedTx: undefined }, (_, value) =>
            typeof value === "bigint" ? String(value) : value,
          ),
        );
      },
      process.env.POOL_SCENARIOS?.split(","),
    );
  },
  1800000,
);
