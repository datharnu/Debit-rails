import assert from "node:assert/strict";
import type { ChainProvider } from "./node.js";
import type { SeedUtxo } from "./contract.js";
import { settingsRefFor } from "./settings.js";
import { authorityScript } from "./liquidity.js";
import { resolveScriptHash, type NetworkInput } from "@meshsdk/core";
import {
  ReceivableContract,
  type DeploymentV2,
} from "./receivable-contract.js";
import {
  ReceivablePool,
  type MarketPoolDeployment,
} from "./receivable-pool.js";

type Row = { stage: string; [key: string]: any };
export async function recoverPoolSetup(
  provider: ChainProvider,
  network: NetworkInput,
  rows: Row[],
  buyer: string,
) {
  assert.ok(
    !rows.some((row) => row.stage === "funded" || row.stage === "deployment"),
    "Setup recovery is only for an unfunded setup.",
  );
  const stage = (name: string) => {
    const row = [...rows].reverse().find((row) => row.stage === name);
    assert.ok(row, "Missing confirmed setup stage " + name);
    return row.tx as string;
  };
  async function seeds(hash: string): Promise<SeedUtxo[]> {
    const body = await provider.get("txs/" + hash + "/utxos");
    return body.inputs
      .filter((i: any) => !i.reference && !i.collateral)
      .map((i: any) => ({ txHash: i.tx_hash, outputIndex: i.output_index }));
  }
  async function settings(hash: string) {
    const outputs = await provider.fetchUTxOs(hash);
    const matches = [];
    for (const seedUtxo of await seeds(hash)) {
      const ref = settingsRefFor(
        { seedUtxo, authKeyHash: buyer, applyDelay: 60000 },
        0,
      );
      if (
        outputs.some(
          (u) =>
            u.output.address === ref.address &&
            u.output.amount.some(
              (a) =>
                a.unit === ref.policyId + ref.tokenName && a.quantity === "1",
            ),
        )
      )
        matches.push(ref);
    }
    assert.equal(
      matches.length,
      1,
      "Could not authenticate the Settings seed.",
    );
    return matches[0];
  }
  const money = (await provider.fetchUTxOs(stage("currency"))).find(
    (u) => u.input.outputIndex === 0,
  );
  assert.ok(money);
  const assets = money.output.amount.filter((a) => a.unit !== "lovelace");
  assert.equal(assets.length, 1);
  const currency = assets[0].unit.slice(0, 56),
    currencyName = assets[0].unit.slice(56);
  const bookSettings = await settings(stage("book-settings"));
  const bookOutputs = await provider.fetchUTxOs(stage("book-registry"));
  const bookCandidates = [];
  for (const seed of await seeds(stage("book-registry"))) {
    const deployment: DeploymentV2 = {
      seed,
      buyer,
      currency,
      currencyName,
      treasury: buyer,
      settings: bookSettings,
    };
    const contract = new ReceivableContract(
      deployment,
      provider,
      network,
      "receivable_market.mint",
    );
    if (
      bookOutputs.some(
        (u) =>
          u.output.address === contract.address &&
          u.output.amount.some(
            (a) => a.unit === contract.policy && a.quantity === "1",
          ),
      )
    )
      bookCandidates.push({ contract, deployment });
  }
  assert.equal(
    bookCandidates.length,
    1,
    "Could not authenticate registry parameters.",
  );
  const { contract: book, deployment } = bookCandidates[0];
  const credit = await settings(stage("credit-settings"));
  const pools: MarketPoolDeployment[] = [];
  for (let index = 0; index < 2; index++) {
    const hash = stage("pool-init-" + index),
      outputs = await provider.fetchUTxOs(hash),
      matches = [];
    for (const seed of await seeds(hash)) {
      const config: MarketPoolDeployment = {
        seed,
        administrator: buyer,
        currency,
        currencyName,
        settings: credit,
        book: book.policy,
        arbiter: resolveScriptHash(authorityScript(buyer).code, "V3"),
      };
      const pool = new ReceivablePool(config, provider, network);
      if (
        outputs.some(
          (u) =>
            u.output.address === pool.address &&
            u.output.amount.some(
              (a) => a.unit === pool.policy + "504f4f4c" && a.quantity === "1",
            ),
        )
      )
        matches.push({ pool, config });
    }
    assert.equal(matches.length, 1, "Could not authenticate pool parameters.");
    const { state } = await matches[0].pool.read();
    assert.equal(state.available, 0n);
    assert.equal(state.shares, 0n);
    assert.equal(state.loan, null);
    pools.push(matches[0].config);
  }
  const contracts = [
    book,
    ...pools.map((config) => new ReceivablePool(config, provider, network)),
  ];
  const references: (SeedUtxo | undefined)[] = [];
  for (let index = 0; index < contracts.length; index++) {
    const confirmed = [...rows]
      .reverse()
      .find((row) => row.stage === "publish-reference-script-" + index);
    if (!confirmed) {
      references.push(undefined);
      continue;
    }
    const body = await provider.get("txs/" + confirmed.tx + "/utxos");
    assert.equal(
      body.outputs.find((output: any) => output.output_index === 0)
        ?.reference_script_hash,
      contracts[index].policy,
    );
    references.push({ txHash: confirmed.tx, outputIndex: 0 });
  }
  const spentInputs: SeedUtxo[] = [];
  for (const hash of new Set(
    rows
      .filter(
        (row) =>
          typeof row.tx === "string" && !row.stage.endsWith("-submitted"),
      )
      .map((row) => row.tx),
  ))
    spentInputs.push(...(await seeds(hash)));
  return { book: deployment, pools, references, spentInputs };
}
