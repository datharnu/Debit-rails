import { MeshWallet, resolvePaymentKeyHash, YaciProvider } from "@meshsdk/core";
import type { BuiltTx } from "@meshsdk/core";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { InvoiceBook, invoiceMarker } from "./invoice.js";
import { resolveNetwork, waitForTx } from "./node.js";
import { launchSettings, settingsRefFor } from "./settings.js";

const indexer = process.env.INDEXER_URL;
const admin = process.env.YACI_ADMIN_URL;

describe("InvoiceFlow devnet", () => {
  it.skipIf(!indexer || !admin)("accepts and funds a canonical payable once", async () => {
    const provider = new YaciProvider(indexer!, admin!);
    async function wallet(fund: boolean) {
      const brewed = MeshWallet.brew();
      const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
      const instance = new MeshWallet({
        networkId: 0, fetcher: provider, submitter: provider,
        key: { type: "mnemonic", words },
      });
      await instance.init();
      const address = await instance.getChangeAddress();
      if (fund) {
        await provider.addressTopup(address, "10");
        await provider.addressTopup(address, "500");
        await provider.addressTopup(address, "500");
      }
      return { instance, address, key: resolvePaymentKeyHash(address) };
    }

    async function confirmed(tx: BuiltTx) {
      await tx.sign();
      await tx.submit();
      await waitForTx(provider, tx.txHash);
      return tx.txHash;
    }

    const buyer = await wallet(true);
    const lender = await wallet(true);
    const supplier = await wallet(false);
    const network = await resolveNetwork({
      network: "preview", networkId: 0,
      provider: { kind: "yaci", url: indexer!, adminUrl: admin! }, mnemonic: [],
    }, provider);
    const settings = await launchSettings({ provider, wallet: buyer.instance, network });
    const settingsTx = await confirmed(settings.built);
    const [seed] = await provider.fetchAddressUTxOs(buyer.address);
    expect(seed).toBeDefined();

    const book = new InvoiceBook({
      seed: seed.input,
      administrator: buyer.key,
      buyer: buyer.key,
      settings: settingsRefFor(settings.deployment, 0),
    }, provider, network);
    const initTx = await confirmed(await book.initialize(buyer.instance, seed));
    const tip = await provider.get("blocks/latest");
    const terms = {
      buyer: buyer.key,
      supplier: supplier.key,
      financier: lender.key,
      payableDigest: createHash("sha256").update("invoiceflow-test-payable-01").digest("hex"),
      face: 10_000_000n,
      advance: 8_000_000n,
      dueAt: Number(tip.time) * 1000 + 3_600_000,
    };

    const acceptTx = await confirmed(await book.accept(buyer.instance, terms));
    const marker = invoiceMarker(terms);
    expect(await book.find(marker)).toBeDefined();
    await expect(book.accept(buyer.instance, terms)).rejects.toThrow("already registered");

    const fundingTx = await confirmed(await book.fund(lender.instance, terms, supplier.address));
    const supplierUtxos = await provider.fetchAddressUTxOs(supplier.address);
    const payment = supplierUtxos.find((utxo) => utxo.input.txHash === fundingTx);
    expect(payment?.output.amount).toContainEqual({ unit: "lovelace", quantity: "8000000" });
    await expect(book.fund(lender.instance, terms, supplier.address)).rejects.toThrow("no longer accepted");
    console.info(JSON.stringify({
      network: "local-devnet", invoicePolicy: book.policy, invoiceAddress: book.address,
      settingsTx, initTx, acceptTx, fundingTx, marker, paidLovelace: "8000000",
    }));
  }, 180_000);
});
