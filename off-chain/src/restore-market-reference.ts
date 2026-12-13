import { config } from "dotenv";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
import {
  BlockfrostProvider,
  MeshWallet,
  TxBuilder,
  output,
} from "@meshsdk/core";
import { ReceivableContract } from "./receivable-contract.js";
import { waitForTx } from "./node.js";
config({ path: "../.env.local", quiet: true });
async function main() {
  const provider = new BlockfrostProvider("http://127.0.0.1:4173/chain");
  const genesis = await provider.get("genesis");
  if (Number(genesis.network_magic) !== 1) throw new Error("Requires Preprod.");
  const path = "../evidence/milestone-2/preprod.jsonl",
    rows = readFileSync(path, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  if (rows.some((r) => r.stage === "reference-republished"))
    throw new Error("Reference already restored.");
  const d = rows.findLast((r) => r.stage === "deployment");
  const protectedRefs = new Set(
    [d.bookReference, ...d.pools.map((p: any) => p.reference)].map(
      (r) => r.txHash + "#" + r.outputIndex,
    ),
  );
  const words = process.env.INVOICEFLOW_BUYER_MNEMONIC!.trim().split(/\s+/);
  const original = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await original.init();
  const address = await original.getChangeAddress();
  const wallet = {
    getChangeAddress: async () => address,
    getUtxos: async () =>
      (await provider.fetchAddressUTxOs(address)).filter(
        (u) => !protectedRefs.has(u.input.txHash + "#" + u.input.outputIndex),
      ),
    signTx: (tx: string, partial?: boolean) => original.signTx(tx, partial),
  };
  const book = new ReceivableContract(
    d.book,
    provider,
    "preprod",
    "receivable_market.mint",
  );
  const builder = new TxBuilder({ provider, network: "preprod" });
  const tx = await builder.build(
    [
      output({
        address: book.address,
        value: { lovelace: 60000000n },
        scriptRef: book.script,
      }),
    ],
    { payer: wallet },
  );
  await tx.sign({ signers: [{ signTx: wallet.signTx }] });
  appendFileSync(
    path,
    JSON.stringify({
      stage: "reference-republish-submitted",
      tx: tx.txHash,
      signedTx: tx.signedTx,
    }) + "\n",
  );
  await tx.submit();
  await waitForTx(provider, tx.txHash, undefined, 300000);
  const reference = { txHash: tx.txHash, outputIndex: 0 };
  appendFileSync(
    path,
    JSON.stringify({
      stage: "reference-republished",
      tx: tx.txHash,
      reference,
      policy: book.policy,
      reason:
        "Publish at the market script address to exclude it from wallet seed and fee selection. Test ADA remains locked.",
    }) + "\n",
  );
  const publicRows = JSON.parse(
    readFileSync("web/shared-evidence.json", "utf8"),
  );
  publicRows[0].bookReference = reference;
  writeFileSync("web/shared-evidence.json", JSON.stringify(publicRows) + "\n");
  console.log({ reference, policy: book.policy });
}
main().catch((e) => {
  console.error(
    e instanceof Error ? e.message : "Reference restoration failed.",
  );
  process.exitCode = 1;
});
