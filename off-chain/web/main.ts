import {
  BlockfrostProvider,
  BrowserWallet,
  MeshWallet,
  deserializeDatum,
  resolvePaymentKeyHash,
} from "@meshsdk/core";
import type { ConStr } from "@meshsdk/core";
import { InvoiceBook, invoiceMarker } from "../src/invoice.js";
import type { InvoiceDeployment, InvoiceTerms } from "../src/invoice.js";
import "./style.css";
import { LiquidityVault } from "../src/liquidity.js";
declare const __PUBLIC_POOL__: string;
declare const __TREASURY__: string;

declare const __CHAIN_CONFIGURED__: boolean;
declare const __PUBLIC_DEPLOYMENT__: string;

const get = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const message = (text: string) => {
  get("status").textContent = text;
};
const provider = new BlockfrostProvider("/chain");
const connection = get<HTMLSelectElement>("wallet");
let wallet: BrowserWallet | MeshWallet | undefined;
let book: InvoiceBook | undefined;
let treasury = __TREASURY__;
let demoWallets: Partial<Record<string, MeshWallet>> = {};
let role = "Supplier";

try {
  if (!__CHAIN_CONFIGURED__)
    throw new Error(
      "Add your Preprod provider key to .env.local to enable chain access.",
    );
  if (!__PUBLIC_DEPLOYMENT__)
    throw new Error(
      "Add the public InvoiceFlow Preprod deployment to enable invoice access.",
    );
  book = new InvoiceBook(
    JSON.parse(__PUBLIC_DEPLOYMENT__) as InvoiceDeployment,
    provider,
    "preprod",
  );
  get("deployment-status").textContent = `Policy ${book.policy}`;
} catch (error) {
  get("deployment-status").textContent =
    error instanceof Error ? error.message : String(error);
}

async function requirePreprod() {
  const response = await fetch('/chain/genesis', {signal: AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Provider genesis is unavailable.');
  const genesis = await response.json();
  const magic = Number(genesis.network_magic);
  if (magic !== 1) throw new Error(`This deployment requires Preprod (1). Provider returned network magic ${magic}.`);
}

function refreshWallets() {
  connection.replaceChildren(new Option("Select wallet", ""));
  for (const option of BrowserWallet.getInstalledWallets()) {
    connection.add(new Option(option.name, option.name));
  }
}
refreshWallets();
window.addEventListener("focus", refreshWallets);
get("connect").addEventListener("click", async () => {
  try {
    if (!connection.value)
      throw new Error("Select an installed CIP-30 wallet.");
    await requirePreprod();
    const candidate = await BrowserWallet.enable(connection.value);
    if ((await candidate.getNetworkId()) !== 0)
      throw new Error("Switch the wallet to Cardano Preprod.");
    wallet = candidate;
    const walletAddress = await candidate.getChangeAddress();
    get("connect").textContent = walletAddress.slice(0, 16) + "…";
    message(
      "Testnet wallet connected. Review the network and transaction in your wallet before signing.",
    );
  } catch (error) {
    wallet = undefined;
    message(error instanceof Error ? error.message : String(error));
  }
});

const captions: Record<string, [string, string]> = {
  Supplier: [
    "Find an invoice",
    "Look up the current state by its invoice marker.",
  ],
  Buyer: [
    "Accept a payable",
    "Sign an immutable set of financing terms with the allowlisted buyer wallet.",
  ],
  Lender: [
    "Lender position",
    "Deposit test tokens in the buyer pool or redeem idle shares.",
  ],
  Admin: [
    "Deployment",
    "Verify invoice state under the current deployment. Settings authority is managed through the ContractsLibrary CLI.",
  ],
};
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-role]",
)) {
  button.addEventListener("click", () => {
    role = button.dataset.role!;
    if (demoWallets[role]) wallet = demoWallets[role];
    document
      .querySelectorAll("[data-role]")
      .forEach((item) =>
        item.setAttribute("aria-pressed", String(item === button)),
      );
    const [title, description] = captions[role];
    get("role-title").textContent = title;
    get("role-description").textContent = description;
    get("terms").hidden = role !== "Buyer";
    get("supplier-input").hidden = role !== "Lender";
    get("submit-terms").textContent =
      role === "Buyer" ? "Sign buyer acceptance" : "Sign funding transaction";
    message("");
  });
}

get<HTMLFormElement>("lookup").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    if (!book) throw new Error("Preprod deployment is unavailable.");
    const id = get<HTMLInputElement>("marker").value.toLowerCase();
    const invoice = await book.find(id);
    if (!invoice?.output.plutusData)
      throw new Error("Invoice not found at this deployment.");
    const datum = deserializeDatum<ConStr>(invoice.output.plutusData);
    message(
      `${Number(datum.constructor) === 2 ? "Funded" : "Accepted"} · ${invoice.input.txHash}#${invoice.input.outputIndex}`,
    );
  } catch (error) {
    message(error instanceof Error ? error.message : String(error));
  }
});

get<HTMLFormElement>("terms").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = get<HTMLButtonElement>("submit-terms");
  button.disabled = true;
  try {
    if (!wallet || !book)
      throw new Error(
        "Connect a Preprod wallet and configure the deployment first.",
      );
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const raw = JSON.parse(String(data.get("terms")));
    const terms: InvoiceTerms = {
      ...raw,
      face: BigInt(raw.face),
      advance: BigInt(raw.advance),
    };
    if (role !== "Buyer" || !pool || terms.financier !== pool.policy) throw new Error("Set the financier to the configured buyer pool policy.");
    if (demoWallets.Buyer) {
      const tip = await provider.fetchLatestBlock();
      terms.dueAt = Number(tip.time) * 1000 + 1_800_000;
      const signedTerms = JSON.stringify(terms, (_, value) => typeof value === "bigint" ? String(value) : value);
      get<HTMLTextAreaElement>("draw-terms").value = signedTerms;
    }
    const tx=await book.accept(wallet,terms);
    await requirePreprod();
    await tx.sign();
    await tx.submit();
    message(`Submitted ${tx.txHash}. Invoice marker ${invoiceMarker(terms)}.`);
  } catch (error) {
    message(error instanceof Error ? error.message : String(error));
  } finally {
    button.disabled = false;
  }
});
let pool: LiquidityVault | undefined;
try {
  if (book && __PUBLIC_POOL__) {
    pool = new LiquidityVault(JSON.parse(__PUBLIC_POOL__), provider, "preprod");
    if (pool.deployment.book !== book.policy)
      throw new Error("Pool and invoice registry mismatch.");
    get("deployment-status").textContent += " · Pool " + pool.policy;
  }
} catch {
  pool = undefined;
  message("Invalid public pool deployment configuration.");
}

const actions: Record<string, [string, string][]> = {
  Supplier: [
    ["draw", "Receive advance"],
    ["close", "Settle invoice"],
  ],
  Buyer: [["pay", "Repay into escrow"]],
  Lender: [
    ["deposit", "Deposit TEST_USD"],
    ["withdraw", "Redeem shares"],
  ],
  Admin: [
    ["reserve", "Fund reserve"],
    ["freeze", "Freeze new draws"],
    ["resume", "Resume new draws"],
  ],
};
function poolActions() {
  const select = get<HTMLSelectElement>("pool-action");
  select.replaceChildren(
    ...actions[role].map(([id, label]) => new Option(label, id)),
  );
  get("credit-terms").hidden = role !== "Supplier";
  get("pool-units").hidden = role === "Supplier";
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-role]"))
  b.addEventListener("click", poolActions);
poolActions();
get("read-pool").addEventListener("click", async () => {
  try {
    if (!pool)
      throw new Error("Configure the public Preprod pool deployment first.");
    const { state, utxo } = await pool.read();
    get("pool-state").textContent = [
      "Lender cash " + state.available,
      "Reserve " + state.reserve,
      "Lenders " + state.positions.length,
      state.loan
        ? "Invoice " +
          state.loan.marker +
          " · escrow " +
          (state.loan.repaid + state.loan.quote.recourse)
        : "No active loan",
      "UTxO " + utxo.input.txHash + "#" + utxo.input.outputIndex,
    ].join(" · ");
  } catch (e) {
    message(e instanceof Error ? e.message : "Unable to read pool.");
  }
});
get<HTMLFormElement>("pool-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = get<HTMLButtonElement>("pool-submit");
  button.disabled = true;
  try {
    if (!wallet || !book || !pool)
      throw new Error(
        "Connect a test wallet and configure the Preprod deployment.",
      );
    const address = await wallet.getChangeAddress();
    const units = get<HTMLInputElement>("amount").value;
    const value = BigInt(units || "0");
    const action = get<HTMLSelectElement>("pool-action").value;
    let tx;
    switch (action) {
      case "deposit":
        tx = await pool.deposit(wallet, address, value);
        break;
      case "withdraw":
        tx = await pool.withdraw(wallet, address, value);
        break;
      case "reserve":
        tx = await pool.reserve(wallet, value);
        break;
      case "pay":
        tx = await pool.pay(wallet, value);
        break;
      case "close":
        tx = await pool.close(wallet, address, treasury);
        break;
      case "freeze":
        tx = await pool.freeze(wallet, resolvePaymentKeyHash(address));
        break;
      case "resume":
        tx = await pool.resume(wallet);
        break;
      case "draw": {
        const raw = JSON.parse(get<HTMLTextAreaElement>("draw-terms").value);
        tx = await pool.draw(
          wallet,
          book,
          { ...raw, face: BigInt(raw.face), advance: BigInt(raw.advance) },
          address,
        );
        break;
      }
      default:
        throw new Error("Choose a pool action.");
    }
    await requirePreprod();
    await tx.sign();
    await tx.submit();
    message(
      "Submitted " + tx.txHash + ". Refresh the pool after confirmation.",
    );
  } catch (e) {
    message(e instanceof Error ? e.message : "Transaction failed.");
  } finally {
    button.disabled = false;
  }
});

let burner: MeshWallet | undefined;
get("burner").addEventListener("click", async () => {
  try {
    await requirePreprod();
    if (!burner) {
      const key = "invoiceflow.preprod.burner";
      const words = sessionStorage.getItem(key)?.split(" ") ?? MeshWallet.brew(false, 256);
      burner = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider, key: { type: "mnemonic", words } });
      await burner.init();
      sessionStorage.setItem(key, words.join(" "));
    }
    wallet = burner;
    get<HTMLButtonElement>("faucet").disabled = false;
    get<HTMLButtonElement>("start-demo").disabled = false;
    message("Preprod test wallet selected. Use test assets only. Address " + await burner.getChangeAddress());
  } catch {
    message("Could not open the test wallet. Check Preprod status and try again.");
  }
});
get("faucet").addEventListener("click", async () => {
  const button = get<HTMLButtonElement>("faucet");
  if (!burner) return;
  button.disabled = true;
  try {
    const response = await fetch("/api/faucet", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: await burner.getChangeAddress() }),
    });
    const result = await response.json();
    message(response.ok ? "Test ADA sent. Confirmed balance may take a minute. Transaction " + result.hash : result.error);
  } catch {
    message("The test ADA faucet is unavailable. Try again later.");
  } finally {
    button.disabled = false;
  }
});

const page = location.pathname.replace(/\/$/, "");
if (page === "/status" || page === "/verify-receipts") {
  get("verification").hidden = false;
  const receiptPage = page === "/verify-receipts";
  get("verification-title").textContent = receiptPage ? "Verify full-repayment settlement" : "Network and deployment status";
  get("verify").textContent = receiptPage ? "Verify published scenario" : "Check Preprod";
  get("verify").addEventListener("click", async () => {
    const result = get("verification-result");
    result.textContent = "Reading Cardano Preprod…";
    try {
      await requirePreprod();
      const { publishedSettlement } = await import("./published-settlement.js");
      if (receiptPage) {
        const { verifySettlement } = await import("../src/receipt.js");
        const checked = await verifySettlement(provider, publishedSettlement);
        result.textContent = "Confirmed settlement · TEST_USD units\n" + JSON.stringify(checked.actual, (_, v) => typeof v === "bigint" ? String(v) : v, 2);
      } else {
        result.textContent = "Cardano Preprod · network magic 1\nInvoice policy " + (book?.policy ?? publishedSettlement.invoicePolicy) +
          "\nPool policy " + (pool?.policy ?? publishedSettlement.poolPolicy);
      }
    } catch {
      result.textContent = "Could not verify this result on Preprod. Try again or check the published transaction in the explorer.";
    }
  });
  if (!receiptPage) get("verify").click();
}

get("start-demo").addEventListener("click", async () => {
  const button = get<HTMLButtonElement>("start-demo");
  if (!burner) return;
  button.disabled = true;
  try {
    await requirePreprod();
    const createWallet = async () => {
      const testWallet = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider,
        key: { type: "mnemonic", words: MeshWallet.brew(false, 256) } });
      await testWallet.init();
      return testWallet;
    };
    const [supplier, lender] = await Promise.all([createWallet(), createWallet()]);
    const { openJudgeSession } = await import("./judge-session.js");
    const session = await openJudgeSession(provider, burner, supplier, lender, message);
    book = session.book;
    pool = session.pool;
    treasury = session.buyer;
    demoWallets = { Buyer: burner, Supplier: supplier, Lender: lender, Admin: burner };
    wallet = demoWallets[role];
    const terms = {
      buyer: resolvePaymentKeyHash(session.buyer), supplier: resolvePaymentKeyHash(session.supplier),
      financier: pool.policy, payableDigest: Array.from(crypto.getRandomValues(new Uint8Array(32)),
        n => n.toString(16).padStart(2, "0")).join(""),
      face: "1000000", advance: "800000", dueAt: 0,
    };
    const input = document.querySelector<HTMLTextAreaElement>('[name="terms"]')!;
    input.value = JSON.stringify(terms, null, 2);
    get("deployment-status").textContent = "Your Preprod invoice policy " + book.policy + " · Pool " + pool.policy;
    message("Demo ready. Keep this tab open. Deposit 1000000 TEST_USD as Lender, accept as Buyer, draw as Supplier, repay 1000000 as Buyer, settle as Supplier, then redeem 1000000 shares as Lender. Wait for each transaction to confirm.");
  } catch (error) {
    message(error instanceof Error && /^(Wait for test ADA|Request test ADA|Preprod confirmation)/.test(error.message)
      ? error.message : "Could not finish demo setup. Check the last transaction on Preprod before retrying.");
    button.disabled = false;
  }
});
