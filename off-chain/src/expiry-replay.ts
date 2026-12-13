import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  deserializeDatum,
  type NetworkInput,
  type BuiltTx,
  type UTxO,
} from "@meshsdk/core";
import {
  ReceivableContract,
  type DeploymentV2,
} from "./receivable-contract.js";
import { chainTime } from "./settings.js";
import { waitForTx, type ChainProvider } from "./node.js";
import type { Actor } from "./core-replay.js";

export async function runExpiryReplay(
  provider: ChainProvider,
  network: NetworkInput,
  actor: Actor,
  base: DeploymentV2,
  record: (row: object) => void,
  options: {
    existing?: { deployment: DeploymentV2; terms?: any };
    protectedInputs?: { txHash: string; outputIndex: number }[];
    spentInputs?: { txHash: string; outputIndex: number }[];
  } = {},
) {
  const spent = new Set<string>(
    (options.spentInputs ?? []).map((i) => i.txHash + "#" + i.outputIndex),
  );
  const protectedInputs = new Set(
    (options.protectedInputs ?? []).map((i) => i.txHash + "#" + i.outputIndex),
  );
  const wallet = {
    getChangeAddress: async () => actor.address,
    getUtxos: async () =>
      (await provider.fetchAddressUTxOs(actor.address)).filter(
        (u) =>
          !spent.has(u.input.txHash + "#" + u.input.outputIndex) &&
          !protectedInputs.has(u.input.txHash + "#" + u.input.outputIndex),
      ),
    signTx: (tx: string, partial?: boolean, full?: boolean) =>
      actor.wallet.signTx!(tx, partial, full),
  };
  async function confirm(stage: string, tx: BuiltTx) {
    await tx.sign({ signers: [{ signTx: wallet.signTx }] });
    record({
      stage: stage + "-submitted",
      tx: tx.txHash,
      signedTx: tx.signedTx,
    });
    await tx.submit();
    await waitForTx(provider, tx.txHash, undefined, 300000);
    tx.inputs.forEach((u) => spent.add(u.txHash + "#" + u.outputIndex));
    let out: UTxO[] = [];
    for (let i = 0; i < 90; i++) {
      try {
        out = await provider.fetchUTxOs(tx.txHash);
        if (out.length) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 2000));
    }
    assert.ok(out.length, "Transaction outputs not indexed.");
    for (let attempt = 0; attempt < 90; attempt++) {
      const live = await provider.fetchAddressUTxOs(actor.address);
      if (
        !live.some((u) =>
          tx.inputs.some(
            (i) =>
              i.txHash === u.input.txHash &&
              i.outputIndex === u.input.outputIndex,
          ),
        )
      )
        break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    record({ stage, tx: tx.txHash });
    return out;
  }
  const seed = options.existing
    ? undefined
    : (await wallet.getUtxos()).find(
        (u) =>
          u.output.amount.length === 1 &&
          !u.output.scriptRef &&
          BigInt(u.output.amount[0].quantity) > 10000000n,
      );
  assert.ok(
    options.existing || seed,
    "Need a separate non-reference test-ADA seed.",
  );
  const deployment = options.existing?.deployment ?? {
    ...base,
    seed: seed!.input,
  };
  const book = new ReceivableContract(
    deployment,
    provider,
    network,
    "receivable_recovery.mint",
  );
  if (!options.existing) {
    record({
      stage: "expiry-deployment",
      deployment,
      policy: book.policy,
      address: book.address,
    });
    await confirm("expiry-registry", await book.initialize(wallet, seed!));
  } else {
    await book.find("");
  }
  const terms = options.existing?.terms
    ? {
        ...options.existing.terms,
        face: BigInt(options.existing.terms.face),
        limit: BigInt(options.existing.terms.limit),
      }
    : {
        supplier: actor.key,
        digest: createHash("sha256")
          .update(book.policy + "expiry-proof")
          .digest("hex"),
        face: 1000000n,
        limit: 800000n,
        due:
          (await chainTime(provider)) +
          (network === "preprod" ? 240000 : 30000),
      };
  record({ stage: "expiry-terms", terms, marker: book.marker(terms) });
  let invoice: UTxO | undefined;
  if (options.existing?.terms) {
    invoice = await book.find(book.marker(terms));
  } else {
    const accepted = await confirm(
      "expiry-accept",
      await book.accept(wallet, terms),
    );
    invoice = accepted.find((u) =>
      u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
    );
  }
  assert.ok(invoice, "Expected accepted invoice.");
  const current = book.decode(invoice);
  if (current.closed)
    throw new Error(
      "Recovery invoice is already terminal; verify its recorded refund instead of replaying.",
    );
  if (current.claims.length || current.paid)
    throw new Error("Refuse recovery of a funded or paid invoice.");
  let outputs: UTxO[] = [];
  if (current.reserve === 0n) {
    outputs = await confirm(
      "expiry-reserve",
      await book.payment(wallet, invoice, 40000n, true),
    );
    invoice = outputs.find((u) =>
      u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
    )!;
  } else assert.equal(current.reserve, 40000n);
  while ((await chainTime(provider)) <= terms.due + 2000)
    await new Promise((r) => setTimeout(r, 2000));
  const tx = await book.expire(wallet, invoice, actor.address);
  outputs = await confirm("expiry-refund", tx);
  const terminal = outputs.find((u) =>
    u.output.amount.some((a) => a.unit === book.policy + book.marker(terms)),
  )!;
  assert.equal(book.decode(terminal).closed, true);
  assert.equal(book.decode(terminal).claims.length, 0);
  assert.equal(
    outputs
      .filter((u) => u.output.address === actor.address)
      .reduce(
        (sum, u) =>
          sum +
          BigInt(
            u.output.amount.find((a) => a.unit === book.currency)?.quantity ??
              "0",
          ),
        0n,
      ) >= 40000n,
    true,
  );
  const tagged = outputs.filter((u) => {
    if (!u.output.plutusData) return false;
    const d = deserializeDatum<any>(u.output.plutusData);
    return (
      Number(d.constructor) === 0 &&
      d.fields?.length === 3 &&
      d.fields[0].bytes === book.policy &&
      d.fields[1].bytes === book.marker(terms) &&
      Number(d.fields[2].int) === 4
    );
  });
  assert.equal(tagged.length, 1);
  assert.equal(tagged[0].output.address, actor.address);
  assert.equal(
    tagged[0].output.amount.find((a) => a.unit === book.currency)?.quantity,
    "40000",
  );
  await assert.rejects(() => book.expire(wallet, terminal, actor.address));
  record({
    stage: "expiry-verified",
    policy: book.policy,
    marker: book.marker(terms),
    refund: tx.txHash,
    reserveRefund: "40000",
    terminal: true,
    repeatRejected: true,
  });
}
