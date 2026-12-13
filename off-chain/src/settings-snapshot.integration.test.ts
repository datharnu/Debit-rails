import { it } from "vitest";
import { MeshWallet, YaciProvider, resolvePaymentKeyHash } from "@meshsdk/core";
import { mkdirSync, appendFileSync, writeFileSync } from "node:fs";
import { resolveNetwork } from "./node.js";
import { runSettingsSnapshotReplay } from "./settings-snapshot-replay.js";
import { verifySettingsSnapshot } from "./settings-snapshot-receipt.js";
it.skipIf(!process.env.INDEXER_URL || !process.env.YACI_ADMIN_URL)(
  "composes real delayed Settings with immutable v2 draw snapshots",
  async () => {
    const provider = new YaciProvider(
      process.env.INDEXER_URL!,
      process.env.YACI_ADMIN_URL!,
    );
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
    for (const ada of ["10", "2000", "2000"])
      await provider.addressTopup(address, ada);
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
    mkdirSync("../evidence/library-extension", { recursive: true });
    const rows: any[] = [];
    await runSettingsSnapshotReplay(
      provider,
      network,
      { wallet, address, key: resolvePaymentKeyHash(address) },
      (row) => {
        rows.push(
          JSON.parse(
            JSON.stringify(row, (_, v) =>
              typeof v === "bigint" ? String(v) : v,
            ),
          ),
        );
        appendFileSync(
          "../evidence/library-extension/settings-devnet.jsonl",
          JSON.stringify(row, (_, v) =>
            typeof v === "bigint" ? String(v) : v,
          ) + "\n",
        );
        console.log({ ...row, signedTx: undefined });
      },
    );
    const verification = await verifySettingsSnapshot(provider, network, rows);
    writeFileSync(
      "../evidence/library-extension/settings-devnet-verification.json",
      JSON.stringify(verification, null, 2) + "\n",
    );
  },
  1800000,
);
