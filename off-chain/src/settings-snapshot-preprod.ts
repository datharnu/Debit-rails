import { config } from "dotenv";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import {
  BlockfrostProvider,
  MeshWallet,
  resolvePaymentKeyHash,
} from "@meshsdk/core";
import { settingsRefFor, type SettingsDeployment } from "./settings.js";
import {
  ReceivableContract,
  type DeploymentV2,
} from "./receivable-contract.js";
import { runSettingsSnapshotReplay } from "./settings-snapshot-replay.js";
config({ path: "../.env.local", quiet: true });
async function main() {
  const path = "../evidence/library-extension/settings-preprod.jsonl";
  if (existsSync(path) && process.env.SETTINGS_RESUME_PREPARE !== "1")
    throw new Error(
      "Existing Settings proof journal: inspect confirmed and pending state before recovery; do not start a duplicate replay.",
    );
  const base = process.env.PREPROD_RECEIPTS_API;
  if (!base)
    throw new Error(
      "Set PREPROD_RECEIPTS_API to the configured Preprod transaction proxy.",
    );
  const provider = new BlockfrostProvider(base);
  if (Number((await provider.get("genesis")).network_magic) !== 1)
    throw new Error("Requires actual Preprod magic 1.");
  const words = process.env.INVOICEFLOW_BUYER_MNEMONIC?.trim().split(/\s+/);
  if (!words?.length) throw new Error("Missing configured Preprod test buyer.");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  mkdirSync("../evidence/library-extension", { recursive: true });
  let prepared: string | undefined;
  let confirmedCurrency: string | undefined;
  let existing:
    | {
        protocol: SettingsDeployment;
        book: DeploymentV2;
        spentInputs: { txHash: string; outputIndex: number }[];
      }
    | undefined;
  if (existsSync(path)) {
    const rows = readFileSync(path, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    if (
      rows.some(
        (r) =>
          ![
            "prepare-submitted",
            "prepare",
            "prepare-recovered",
            "currency-submitted",
            "currency",
            "currency-recovered",
            "protocol-settings-submitted",
            "protocol-settings",
            "registry-submitted",
            "registry",
          ].includes(r.stage),
      )
    )
      throw new Error(
        "Only confirmed setup-only recovery is supported; inspect other state before continuing.",
      );
    prepared = rows.find((r) => r.stage === "prepare-submitted")?.tx;
    if (!prepared) throw new Error("Missing prepared setup transaction.");
    await provider.get("txs/" + prepared);
    confirmedCurrency = rows.find((r) => r.stage === "currency-submitted")?.tx;
    if (confirmedCurrency) await provider.get("txs/" + confirmedCurrency);
    const settingsTx = rows.find(
        (r) => r.stage === "protocol-settings-submitted",
      )?.tx,
      registryTx = rows.find((r) => r.stage === "registry-submitted")?.tx;
    if (settingsTx || registryTx) {
      if (!settingsTx || !registryTx || !confirmedCurrency)
        throw new Error(
          "Partial setup is not the supported authenticated recovery boundary.",
        );
      const spentInputs: { txHash: string; outputIndex: number }[] = [];
      for (const r of rows.filter((r) => r.stage.endsWith("-submitted"))) {
        const body = await provider.get("txs/" + r.tx + "/utxos");
        for (const i of body.inputs.filter(
          (i: any) => !i.reference && !i.collateral,
        ))
          spentInputs.push({ txHash: i.tx_hash, outputIndex: i.output_index });
      }
      const body = await provider.get("txs/" + settingsTx + "/utxos"),
        outputs = await provider.fetchUTxOs(settingsTx);
      const units = outputs
        .flatMap((u) => u.output.amount)
        .filter(
          (a) => a.unit.endsWith("73657474696e6773") && a.unit.length === 72,
        );
      if (units.length !== 1)
        throw new Error("Expected unique published protocol Settings asset.");
      let protocol: SettingsDeployment | undefined;
      for (const i of body.inputs.filter(
        (i: any) => !i.reference && !i.collateral,
      )) {
        const candidate = {
          seedUtxo: { txHash: i.tx_hash, outputIndex: i.output_index },
          authKeyHash: resolvePaymentKeyHash(address),
          applyDelay: 60000,
        };
        if (
          settingsRefFor(candidate, 0).policyId === units[0].unit.slice(0, 56)
        )
          protocol = candidate;
      }
      if (!protocol)
        throw new Error("Cannot rederive authentic protocol Settings.");
      const minted = (await provider.fetchUTxOs(confirmedCurrency))
        .flatMap((u) => u.output.amount)
        .find(
          (a) => a.unit.endsWith("544553545f555344") && a.unit.length === 72,
        );
      if (!minted) throw new Error("Missing test currency.");
      const registry = await provider.get("txs/" + registryTx + "/utxos"),
        registryOutputs = await provider.fetchUTxOs(registryTx);
      let book: DeploymentV2 | undefined;
      for (const i of registry.inputs.filter(
        (i: any) => !i.reference && !i.collateral,
      )) {
        const candidate = {
          seed: { txHash: i.tx_hash, outputIndex: i.output_index },
          buyer: resolvePaymentKeyHash(address),
          currency: minted.unit.slice(0, 56),
          currencyName: minted.unit.slice(56),
          treasury: resolvePaymentKeyHash(address),
          settings: settingsRefFor(protocol, 0),
        };
        const contract = new ReceivableContract(
          candidate,
          provider,
          "preprod",
          "receivable_market.mint",
        );
        if (
          registryOutputs.some(
            (u) =>
              u.output.address === contract.address &&
              u.output.amount.some(
                (a) => a.unit === contract.policy && a.quantity === "1",
              ),
          )
        )
          book = candidate;
      }
      if (!book)
        throw new Error("Cannot rederive authenticated empty market registry.");
      await new ReceivableContract(
        book,
        provider,
        "preprod",
        "receivable_market.mint",
      ).find("");
      existing = { protocol, book, spentInputs };
    }
  }
  const publicDeployment = JSON.parse(
    readFileSync("web/shared-evidence.json", "utf8"),
  )[0];
  const protectedInputs = [
    publicDeployment.bookReference,
    ...publicDeployment.pools.map((p: any) => p.reference),
  ];
  await runSettingsSnapshotReplay(
    provider,
    "preprod",
    { wallet, address, key: resolvePaymentKeyHash(address) },
    (row) => {
      appendFileSync(
        path,
        JSON.stringify({ network: "cardano-preprod", ...row }, (_, v) =>
          typeof v === "bigint" ? String(v) : v,
        ) + "\n",
      );
      console.log(
        JSON.stringify({ ...row, signedTx: undefined }, (_, v) =>
          typeof v === "bigint" ? String(v) : v,
        ),
      );
    },
    protectedInputs,
    prepared,
    confirmedCurrency,
    existing,
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Settings snapshot replay failed.",
  );
  process.exitCode = 1;
});
