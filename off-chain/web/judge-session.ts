import { output, resolvePaymentKeyHash, resolveScriptHash, TxBuilder } from "@meshsdk/core";
import type { BlockfrostProvider, BuiltTx, MeshWallet } from "@meshsdk/core";
import { InvoiceBook } from "../src/invoice.js";
import { authorityScript, LiquidityVault, mintTestUsd, pricingData } from "../src/liquidity.js";
import { launchSettings, settingsRefFor } from "../src/settings.js";

export async function openJudgeSession(
  provider: BlockfrostProvider,
  buyerWallet: MeshWallet,
  supplierWallet: MeshWallet,
  lenderWallet: MeshWallet,
  report: (status: string) => void,
) {
  const buyer = await buyerWallet.getChangeAddress();
  const supplier = await supplierWallet.getChangeAddress();
  const lender = await lenderWallet.getChangeAddress();
  const key = resolvePaymentKeyHash(buyer);
  const builder = new TxBuilder({ provider, network: "preprod" });
  const purse = () => provider.fetchAddressUTxOs(buyer);
  const seed = async () => {
    const utxo = (await purse()).find(u => u.output.amount.length === 1 &&
      BigInt(u.output.amount[0].quantity) >= 8_000_000n);
    if (!utxo) throw new Error("Wait for test ADA to reach your buyer wallet.");
    return utxo;
  };
  async function confirm(label: string, tx: BuiltTx) {
    report(label + " · " + tx.txHash);
    await tx.sign();
    await tx.submit();
    const deadline = Date.now() + 180_000;
    const change = tx.outputs.filter(out => out.address === buyer);
    while (Date.now() < deadline) {
      try {
        if ((await provider.fetchUTxOs(tx.txHash)).length) {
          const live = await purse();
          if (change.every(out => live.some(u => u.input.txHash === tx.txHash && u.input.outputIndex === out.outputIndex))) return;
        }
      } catch {
        // The provider can return 404 before the next block is indexed.
      }
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    throw new Error("Preprod confirmation timed out. Preserve the transaction ID shown above.");
  }
  if ((await purse()).reduce((n,u) => n + BigInt(u.output.amount.find(a => a.unit === "lovelace")?.quantity ?? 0), 0n) < 145_000_000n)
    throw new Error("Request test ADA and wait for the buyer wallet balance to update.");
  await confirm("Preparing buyer inputs", await builder.build(
    Array.from({ length: 7 }, () => output({ address: buyer, value: { lovelace: 10_000_000n } })), { payer: buyerWallet },
  ));
  const money = await mintTestUsd(buyerWallet, provider, "preprod", await seed(), buyer);
  await confirm("Minting demo TEST_USD", money.tx);
  await confirm("Funding supplier and lender wallets", await builder.build([
    output({ address: supplier, value: { lovelace: 8_000_000n } }),
    output({ address: supplier, value: { lovelace: 8_000_000n } }),
    output({ address: lender, value: { lovelace: 8_000_000n, [money.unit]: 1_000_000n } }),
    output({ address: lender, value: { lovelace: 8_000_000n } }),
  ], { payer: buyerWallet }));
  const settings = await launchSettings({ provider, network: "preprod", wallet: buyerWallet, applyDelay: 60_000 });
  await confirm("Creating invoice settings", settings.built);
  const bookSeed = await seed();
  const book = new InvoiceBook({ seed: bookSeed.input, administrator: key, buyer: key,
    settings: settingsRefFor(settings.deployment, 0) }, provider, "preprod");
  await confirm("Opening the invoice registry", await book.initialize(buyerWallet, bookSeed));
  const credit = await launchSettings({ provider, network: "preprod", wallet: buyerWallet, applyDelay: 60_000,
    initialValue: pricingData({ buyer: key, paused: false, advanceBps: 8000n, exposureCap: 800000n, recourseBps: 1000n,
      originationBps: 100n, spreadShareBps: 2000n, base: 200n, slope1: 600n, slope2: 1500n, optimal: 8000n }) });
  await confirm("Creating credit settings", credit.built);
  const poolSeed = await seed();
  const authority = authorityScript(key);
  const pool = new LiquidityVault({ seed: poolSeed.input, administrator: key, currencyPolicy: money.policy,
    currencyName: money.name, settings: settingsRefFor(credit.deployment, 0), book: book.policy,
    arbiter: resolveScriptHash(authority.code, authority.version), treasury: key }, provider, "preprod");
  await confirm("Opening your credit pool", await pool.initialize(buyerWallet, poolSeed));
  return { book, pool, buyer, supplier };
}
