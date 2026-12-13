import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  output,
  TxBuilder,
  type BuiltTx,
  type NetworkInput,
  type UTxO,
} from "@meshsdk/core";
import { launchSettings, settingsRefFor, chainTime } from "./settings.js";
import { waitForTx, type ChainProvider } from "./node.js";
import { mintTestUsd } from "./liquidity.js";
import {
  ReceivableContract,
  type TermsV2,
  type DeploymentV2,
} from "./receivable-contract.js";
import { settleReceivable, type FinancingClaim } from "./receivable-v2.js";
import { verifyReceivableReceipt } from "./receivable-receipt.js";
import type { Actor } from "./core-replay.js";

export async function runReceivableReplay(
  provider: ChainProvider,
  network: NetworkInput,
  actors: { buyer: Actor; supplier: Actor; lenderA: Actor; lenderB: Actor },
  record: (row: object) => void,
  options: {
    deployment?: DeploymentV2;
    scenarios?: string[];
    attempt?: string;
    raceOnly?: boolean;
  } = {},
) {
  const { buyer, supplier, lenderA, lenderB } = actors;
  const signer = (wallet: Actor["wallet"]) => ({
    signTx: async (tx: string, partial?: boolean, full?: boolean) => {
      if (!wallet.signTx) throw new Error("Replay requires a signing wallet.");
      return wallet.signTx(tx, partial, full);
    },
  });
  async function waitUntil(check: () => Promise<boolean>, timeout: number) {
    const end = Date.now() + timeout;
    while (!(await check())) {
      if (Date.now() >= end) throw new Error("Replay indexer wait timed out.");
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  assert.equal(
    new Set(Object.values(actors).map((actor) => actor.key)).size,
    4,
  );
  const builder = new TxBuilder({ provider, network });
  async function confirm(stage: string, tx: BuiltTx, signers = [buyer.wallet]) {
    await tx.sign({ signers: signers.map(signer) });
    await tx.submit();
    await waitForTx(provider, tx.txHash, undefined, 300000);
    await waitUntil(async () => {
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
    }, 120000);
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
        u.output.amount.length === 1 &&
        BigInt(u.output.amount[0].quantity) > 6_000_000n,
    );
    if (!found) throw new Error("Missing separate seed.");
    return found;
  }
  async function prepare(): Promise<DeploymentV2> {
    await confirm(
      "prepare",
      await builder.build(
        [
          ...Array.from({ length: 8 }, () =>
            output({
              address: buyer.address,
              value: { lovelace: 15_000_000n },
            }),
          ),
          output({
            address: supplier.address,
            value: { lovelace: 20_000_000n },
          }),
          output({
            address: lenderA.address,
            value: { lovelace: 100_000_000n },
          }),
          output({
            address: lenderB.address,
            value: { lovelace: 100_000_000n },
          }),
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
      "lender-capital",
      await builder.build(
        [
          output({
            address: lenderA.address,
            value: { lovelace: 10_000_000n, [money.unit]: 10_000_000n },
          }),
          output({
            address: lenderB.address,
            value: { lovelace: 10_000_000n, [money.unit]: 10_000_000n },
          }),
        ],
        { payer: buyer.wallet },
      ),
    );
    const settings = await launchSettings({
      wallet: buyer.wallet,
      provider,
      network,
      applyDelay: 60000,
    });
    await confirm("settings", settings.built);
    const original = await seed();
    const deployment: DeploymentV2 = {
      seed: original.input,
      buyer: buyer.key,
      currency: money.policy,
      currencyName: money.name,
      treasury: buyer.key,
      settings: settingsRefFor(settings.deployment, 0),
    };
    const created = new ReceivableContract(deployment, provider, network);
    await confirm("registry", await created.initialize(buyer.wallet, original));
    record({
      stage: "deployment",
      deployment,
      policy: created.policy,
      address: created.address,
    });
    return deployment;
  }
  const deployment = options.deployment ?? (await prepare());
  assert.equal(deployment.buyer, buyer.key);
  const contract = new ReceivableContract(deployment, provider, network);
  const money = { unit: deployment.currency + deployment.currencyName };
  const addresses = Object.fromEntries(
    Object.values(actors).map((actor) => [actor.key, actor.address]),
  );
  const hash = (label: string) =>
    createHash("sha256")
      .update(contract.policy + (options.attempt ?? "") + label)
      .digest("hex");
  const receipts = [];
  for (const scenario of options.scenarios ?? ["full", "partial", "default"]) {
    const terms = {
      supplier: supplier.key,
      digest: hash(scenario),
      face: 1_000_000n,
      limit: 800_000n,
      due:
        (await chainTime(provider)) + (network === "preprod" ? 600000 : 120000),
    };
    const acceptance = await confirm(
      scenario + "-accept",
      await contract.accept(buyer.wallet, terms),
    );
    const marker = contract.marker(terms);
    const read = async () => {
      await waitUntil(async () => {
        try {
          await contract.find(marker);
          return true;
        } catch {
          return false;
        }
      }, 120000);
      return contract.find(marker);
    };
    await confirm(
      scenario + "-reserve",
      await contract.payment(buyer.wallet, await read(), 40000n, true),
    );
    const a = {
      id: hash(scenario + "-a"),
      lender: lenderA.key,
      principal: 500000n,
      lenderDue: 510000n,
      feeDue: 5000n,
      recourse: 50000n,
    };
    const b = {
      id: hash(scenario + "-b"),
      lender: lenderB.key,
      principal: 300000n,
      lenderDue: 306000n,
      feeDue: 3000n,
      recourse: 30000n,
    };
    const drawA = await confirm(
      scenario + "-draw-a",
      await contract.draw(lenderA.wallet, await read(), a, supplier.address),
      [lenderA.wallet, supplier.wallet],
    );
    const common = await read();
    const drawB = await contract.draw(
      lenderB.wallet,
      common,
      b,
      supplier.address,
    );
    const competing = await contract.draw(
      lenderA.wallet,
      common,
      { ...b, id: hash(scenario + "-race"), lender: lenderA.key },
      supplier.address,
    );
    const funding = await confirm(scenario + "-draw-b", drawB, [
      lenderB.wallet,
      supplier.wallet,
    ]);
    await competing.sign({
      signers: [lenderA.wallet, supplier.wallet].map(signer),
    });
    await assert.rejects(() => competing.submit());
    record({
      stage: scenario + "-race-rejected",
      attempted: competing.txHash,
      commonInput: common.input,
    });
    const live = await read();
    await assert.rejects(() =>
      contract.draw(
        lenderA.wallet,
        live,
        { ...b, id: hash(scenario + "-over") },
        supplier.address,
      ),
    );
    const paid =
      scenario === "full" ? 1000000n : scenario === "partial" ? 600000n : 0n;
    let payment: string | null = null;
    if (paid)
      payment = await confirm(
        scenario + "-pay",
        await contract.payment(buyer.wallet, live, paid),
      );
    if (paid !== terms.face)
      await waitUntil(
        async () => (await chainTime(provider)) > terms.due + 2000,
        800000,
      );
    const before = await read();
    const expected = settleReceivable(
      { face: terms.face, limit: terms.limit, claims: [a, b] },
      paid,
      40000n,
    );
    const close = await confirm(
      scenario + "-close",
      await contract.close(buyer.wallet, before, addresses),
    );
    const outputs = await provider.fetchUTxOs(close);
    for (const claim of expected.claims) {
      const target = addresses[claim.lender];
      const received = outputs
        .filter((u) => u.output.address === target)
        .reduce(
          (sum, u) =>
            sum +
            BigInt(
              u.output.amount.find((asset) => asset.unit === money.unit)
                ?.quantity ?? "0",
            ),
          0n,
        );
      assert.equal(received, claim.paid);
    }
    assert.equal(contract.decode(await read()).closed, true);
    const receipt = {
      scenario,
      acceptance,
      drawA,
      funding,
      payment,
      close,
      marker,
      policy: contract.policy,
      address: contract.address,
      currency: money.unit,
      supplier: supplier.address,
      treasury: buyer.address,
      lenderA: lenderA.address,
      lenderB: lenderB.address,
      expected,
    };
    await verifyReceivableReceipt(provider, receipt);
    receipts.push(receipt);
    record({ stage: "receipt", ...receipt });
  }
  if (!options.raceOnly) {
    const independent: {
      lender: Actor;
      terms: TermsV2;
      claim: FinancingClaim;
      invoice: UTxO;
    }[] = [];
    for (let index = 0; index < 2; index++) {
      const lender = index ? lenderB : lenderA;
      const terms = {
        supplier: supplier.key,
        digest: hash("parallel-" + index),
        face: 1000000n,
        limit: 800000n,
        due: (await chainTime(provider)) + 600000,
      };
      await confirm(
        "parallel-accept-" + index,
        await contract.accept(buyer.wallet, terms),
      );
      const claim = {
        id: hash("parallel-claim-" + index),
        lender: lender.key,
        principal: 500000n,
        lenderDue: 510000n,
        feeDue: 5000n,
        recourse: 50000n,
      };
      independent.push({
        lender,
        terms,
        claim,
        invoice: await contract.find(contract.marker(terms)),
      });
    }
    const draws = await Promise.all(
      independent.map((item) =>
        contract.draw(
          item.lender.wallet,
          item.invoice,
          item.claim,
          supplier.address,
        ),
      ),
    );
    await Promise.all(
      draws.map((tx, index) =>
        confirm("parallel-draw-" + index, tx, [
          independent[index].lender.wallet,
          supplier.wallet,
        ]),
      ),
    );
    record({
      stage: "independent-invoices-confirmed",
      inputs: independent.map((item) => item.invoice.input),
      transactions: draws.map((tx) => tx.txHash),
    });
    for (const item of independent) {
      const marker = contract.marker(item.terms);
      await confirm(
        "parallel-pay",
        await contract.payment(
          buyer.wallet,
          await contract.find(marker),
          item.terms.face,
        ),
      );
      await confirm(
        "parallel-close",
        await contract.close(
          buyer.wallet,
          await contract.find(marker),
          addresses,
        ),
      );
    }
  }
  const raceTerms: TermsV2 = {
    supplier: supplier.key,
    digest: hash("simultaneous-race"),
    face: 400000n,
    limit: 300000n,
    due: (await chainTime(provider)) + 600000,
  };
  async function raceInvoiceAt(hash: string): Promise<UTxO> {
    let found: UTxO | undefined;
    await waitUntil(async () => {
      try {
        const outputs = await provider.fetchUTxOs(hash);
        found = outputs.find(
          (u) =>
            u.output.address === contract.address &&
            u.output.amount.some(
              (asset) =>
                asset.unit === contract.policy + contract.marker(raceTerms) &&
                asset.quantity === "1",
            ),
        );
        return found !== undefined;
      } catch {
        return false;
      }
    }, 120000);
    assert.ok(found);
    return found;
  }
  const raceMarker = contract.marker(raceTerms);
  let prior: UTxO | undefined;
  try {
    prior = await contract.find(raceMarker);
  } catch {
    /* Fresh payable. */
  }
  if (prior) {
    const existing = contract.decode(prior);
    if (existing.closed) {
      record({ stage: "race-recovery-already-closed", input: prior.input });
      return receipts;
    }
    if (existing.claims.length !== 1)
      throw new Error("Race recovery requires exactly one funded claim.");
    record({
      stage: "race-recovery",
      input: prior.input,
      claim: existing.claims[0],
    });
    let paymentHash = prior.input.txHash;
    if (existing.paid < existing.terms.face)
      paymentHash = await confirm(
        "race-recovery-pay",
        await contract.payment(
          buyer.wallet,
          prior,
          existing.terms.face - existing.paid,
        ),
      );
    const paidInvoice = await raceInvoiceAt(paymentHash);
    await confirm(
      "race-recovery-close",
      await contract.close(buyer.wallet, paidInvoice, addresses),
    );
    return receipts;
  }
  const raceAcceptance = await confirm(
    "race-accept",
    await contract.accept(buyer.wallet, raceTerms),
  );
  const raceInput = await raceInvoiceAt(raceAcceptance);
  const racers = [lenderA, lenderB];
  const raceClaims = racers.map((lender, index) => ({
    id: hash("simultaneous-claim-" + index),
    lender: lender.key,
    principal: 300000n,
    lenderDue: 306000n,
    feeDue: 3000n,
    recourse: 30000n,
  }));
  const races = await Promise.all(
    racers.map((lender, index) =>
      contract.draw(
        lender.wallet,
        raceInput,
        raceClaims[index],
        supplier.address,
      ),
    ),
  );
  await Promise.all(
    races.map((tx, index) =>
      tx.sign({ signers: [racers[index].wallet, supplier.wallet].map(signer) }),
    ),
  );
  const submissions = await Promise.allSettled(races.map((tx) => tx.submit()));
  assert.ok(submissions.some((result) => result.status === "fulfilled"));
  record({
    stage: "race-submitted",
    acceptance: raceAcceptance,
    input: raceInput.input,
    attempted: races.map((tx) => tx.txHash),
    submissions: submissions.map((result) => result.status),
  });
  let winner = -1;
  let won: UTxO | undefined;
  await waitUntil(async () => {
    for (let index = 0; index < races.length; index++) {
      try {
        const outputs = await provider.fetchUTxOs(races[index].txHash);
        const invoice = outputs.find((u) =>
          u.output.amount.some(
            (asset) =>
              asset.unit === contract.policy + raceMarker &&
              asset.quantity === "1",
          ),
        );
        if (invoice && contract.decode(invoice).claims.length === 1) {
          winner = index;
          won = invoice;
          return true;
        }
      } catch {
        /* A submitted candidate may not yet be indexed. */
      }
    }
    return false;
  }, 300000);
  assert.ok(won);
  const fundedRace = won;
  const wonState = contract.decode(fundedRace);
  assert.deepEqual(wonState.claims, [raceClaims[winner]]);
  const loser = 1 - winner;
  await assert.rejects(() =>
    contract.draw(
      racers[loser].wallet,
      fundedRace,
      raceClaims[loser],
      supplier.address,
    ),
  );
  record({
    stage: "simultaneous-race-confirmed",
    acceptance: raceAcceptance,
    input: raceInput.input,
    attempted: races.map((tx) => tx.txHash),
    winner: races[winner].txHash,
    submissions: submissions.map((result) => result.status),
    financedPrincipal: wonState.claims[0].principal,
    capacity: raceTerms.limit,
  });
  const racePayment = await confirm(
    "race-pay",
    await contract.payment(buyer.wallet, fundedRace, raceTerms.face),
  );
  const racePaidInvoice = await raceInvoiceAt(racePayment);
  await confirm(
    "race-close",
    await contract.close(buyer.wallet, racePaidInvoice, addresses),
  );
  return receipts;
}
