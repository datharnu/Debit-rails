import { MeshWallet, YaciProvider, resolvePaymentKeyHash } from "@meshsdk/core";
import { it } from "vitest";
import { resolveNetwork } from "./node.js";
import { runCore } from "./core-replay.js";
const indexer = process.env.INDEXER_URL;
const admin = process.env.YACI_ADMIN_URL;
it.skipIf(!indexer || !admin)(
  "confirms four pooled credit settlements on Yaci",
  async () => {
    const provider = new YaciProvider(indexer!, admin!);
    async function actor(fund: boolean) {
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
      if (fund)
        for (const amount of ["10", "500", "500"])
          await provider.addressTopup(address, amount);
      return { wallet, address, key: resolvePaymentKeyHash(address) };
    }
    const buyer = await actor(true);
    const supplier = await actor(false);
    const lender = await actor(false);
    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexer!, adminUrl: admin! },
        mnemonic: [],
      },
      provider,
    );
    await runCore(
      provider,
      network,
      { buyer, supplier, lender },
      false,
      (row) =>
        console.info(
          JSON.stringify(row, (_, v) =>
            typeof v === "bigint" ? v.toString() : v,
          ),
        ),
    );
  },
  600000,
);
