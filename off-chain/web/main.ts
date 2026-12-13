import {
  BlockfrostProvider,
  BrowserWallet,
  MeshWallet,
  type BuiltTx,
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
const provider = new BlockfrostProvider("/chain");
const connection = get<HTMLSelectElement>("wallet");
const dialog = get<HTMLDialogElement>("wallet-dialog");
const nextButton = get<HTMLButtonElement>("next-action");
const minimumDemoAda = 145_000_000n;
let wallet: BrowserWallet | MeshWallet | undefined;
let book: InvoiceBook | undefined;
let treasury = __TREASURY__;
let demoWallets: Partial<Record<string, MeshWallet>> = {};
let role = "Supplier";
let step = 0;
let busy = false;
const completedTransactions = new Map<number, string>();
let submitted: { hash: string; complete: () => void; indexed?: () => Promise<boolean> } | undefined;
const steps = [
  { label: "Create test wallet", title: "Create a test wallet", detail: "Your buyer wallet is created in this tab. It uses Cardano test assets only." },
  { label: "Request test ADA", title: "Fund the buyer wallet", detail: "Request test ADA from the faucet. The demo uses it for network fees and collateral." },
  { label: "Prepare live demo", title: "Prepare the invoice and pool", detail: "InvoiceFlow creates the supplier and lender wallets, funds them, and opens your registry and pool. This takes several Preprod blocks." },
  { label: "Deposit as lender", title: "Put funds in the pool", detail: "The lender deposits 1,000,000 TEST_USD and receives the same number of pool shares." },
  { label: "Approve as buyer", title: "Approve the supplier’s invoice", detail: "The buyer signs a 1,000,000 TEST_USD payable. Cardano records the approval with a unique invoice marker." },
  { label: "Draw as supplier", title: "Take the advance", detail: "The pool advances 800,000 TEST_USD. The supplier receives 720,000 and 80,000 stays in escrow as recourse." },
  { label: "Repay as buyer", title: "Repay the invoice", detail: "The buyer sends 1,000,000 TEST_USD into escrow so the invoice can settle." },
  { label: "Settle the invoice", title: "Distribute the repayment", detail: "The contract credits the lender and pays the protocol fee and supplier residual." },
  { label: "Redeem as lender", title: "Redeem the lender’s shares", detail: "The lender exchanges the 1,000,000 pool shares for the cash credited to the pool." },
] as const;

function message(text: string) {
  get("status").textContent = text;
  get("manual-status").textContent = text;
}
function describeError(error: unknown, fallback: string) {
  const detail = error instanceof Error ? error.message : "";
  if (/JSON|Unexpected token|BigInt/i.test(detail)) return "Check the entered terms or amount and try again.";
  if (/BadInputsUTxO|stale|input.*(missing|spent)/i.test(detail)) return "The pool changed while building this transaction. Wait for Preprod to update, then try again.";
  if (/insufficient|collateral/i.test(detail)) return "The selected wallet needs enough test assets and a separate test ADA output for collateral.";
  if (/rejected|declined|cancelled/i.test(detail)) return "The transaction was declined. Review the wallet and current pool state before retrying.";
  return detail && detail.length < 180 && !/[{}]/.test(detail) ? detail : fallback;
}
function showTransaction(hash: string) {
  const link = get<HTMLAnchorElement>("activity-link");
  link.href = "https://preprod.cexplorer.io/tx/" + hash;
  link.hidden = false;
}
function renderStep() {
  const current = steps[step];
  get("demo-steps").replaceChildren(...steps.map((item, index) => {
    const li = document.createElement("li");
    li.textContent = item.label;
    if (index < step) li.dataset.state = "complete";
    const hash = completedTransactions.get(index);
    if (hash) {
      const proof = document.createElement("a");
      proof.href = "https://preprod.cexplorer.io/tx/" + hash;
      proof.target = "_blank";
      proof.rel = "noopener noreferrer";
      proof.textContent = "Proof ↗";
      proof.setAttribute("aria-label", "View transaction for " + item.label);
      li.append(proof);
    }
    if (index === step) li.setAttribute("aria-current", "step");
    return li;
  }));
  get("next-label").textContent = current ? "STEP " + (step + 1) + " OF " + steps.length : "CONFIRMED ON PREPROD";
  get("next-title").textContent = current?.title ?? "Invoice run complete";
  get("next-detail").textContent = current?.detail ?? "The buyer, supplier and lender transactions are confirmed. Open the last transaction to inspect the lender’s redemption.";
  nextButton.hidden = !current;
  nextButton.textContent = busy ? "Working on Preprod…" : submitted ? "Check confirmation" : current?.label ?? "";
  nextButton.disabled = busy;
  get("activity-indicator").hidden = !busy;
  get("demo-card").setAttribute("aria-busy", String(busy));
}
function setBusy(next: boolean) {
  busy = next;
  renderStep();
}
function advance(expectedStep: number, hash?: string) {
  if (step !== expectedStep) return;
  if (hash) completedTransactions.set(step, hash);
  step++;
  renderStep();
}
async function confirmSubmitted() {
  if (!submitted) return;
  const record = submitted;
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    try {
      if ((await provider.fetchUTxOs(record.hash)).length &&
          (!record.indexed || await record.indexed())) {
        submitted = undefined;
        record.complete();
        message("Confirmed on Cardano Preprod.");
        return;
      }
    } catch {
      // Transaction and address indexes may update on different blocks.
    }
    await new Promise(resolve => setTimeout(resolve, 2500));
  }
  message("Preprod is taking longer than usual. Check confirmation before continuing.");
}
async function send(tx: BuiltTx, after: () => void, indexed?: () => Promise<boolean>) {
  message("Signing the transaction…");
  await tx.sign();
  message("Submitting to Cardano Preprod…");
  try {
    await tx.submit();
  } catch (error) {
    if ((error as { code?: string }).code === "REJECTED") throw error;
    submitted = { hash: tx.txHash, complete: after, indexed };
    showTransaction(tx.txHash);
    message("Delivery could not be confirmed. Check this transaction before retrying.");
    return;
  }
  submitted = { hash: tx.txHash, complete: after, indexed };
  showTransaction(tx.txHash);
  message("Submitted " + tx.txHash + ". Waiting for Preprod confirmation…");
  if (Object.keys(demoWallets).length) await confirmSubmitted();
  else submitted = undefined;
}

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
  const response = await fetch('/chain/genesis', {signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error('Provider genesis is unavailable.');
  const genesis = await response.json();
  const magic = Number(genesis.network_magic);
  if (magic !== 1) throw new Error(`This deployment requires Preprod (1). Provider returned network magic ${magic}.`);
}

function refreshWallets() {
  const extensions = BrowserWallet.getInstalledWallets();
  connection.replaceChildren(...extensions.map(option => new Option(option.name, option.id)));
  get("extension-options").hidden = extensions.length === 0;
  get("wallet-help").textContent = extensions.length
    ? "Only installed Cardano extensions are listed. Choose one set to Preprod, then approve the connection in your wallet."
    : "No Cardano wallet extension was detected. You can run the demo with a test wallet created in this tab.";
}
get("connect").addEventListener("click", () => {
  if (busy) { message("Wait for the current demo action before switching wallets."); return; }
  refreshWallets();
  dialog.showModal();
});
get("wallet-burner").addEventListener("click", () => {
  dialog.close();
  location.assign("/#demo");
  if (location.pathname === "/") nextButton.focus();
});
get("confirm-wallet").addEventListener("click", async () => {
  const button = get<HTMLButtonElement>("confirm-wallet");
  button.disabled = true;
  get("wallet-help").textContent = "Unlock your wallet and approve the connection in its extension popup…";
  let checkingProvider = false;
  try {
    if (!connection.value) throw new Error("No Cardano wallet extension is selected.");
    const candidate = await BrowserWallet.enable(connection.value);
    if ((await candidate.getNetworkId()) !== 0)
      throw new Error("Switch your wallet to Cardano Preprod and reconnect.");
    checkingProvider = true;
    get("wallet-help").textContent = "Checking the Preprod connection…";
    await requirePreprod();
    const address = await candidate.getChangeAddress();
    wallet = candidate;
    get("connect").textContent = address.slice(0, 13) + "…";
    dialog.close();
    if (location.pathname === "/") {
      get<HTMLDetailsElement>("advanced").open = true;
      get("advanced").scrollIntoView({ block: "start" });
      message("Wallet connected. Use the advanced controls for your configured deployment.");
    }
  } catch (error) {
    get("wallet-help").textContent = error instanceof Error && error.message.startsWith("Switch")
      ? error.message : checkingProvider
        ? "The wallet responded, but the Preprod connection could not be completed. Check your connection and try again."
        : "The wallet did not connect. Unlock the extension, select its Cardano account on Preprod, and approve the connection request.";
  } finally {
    button.disabled = false;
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
    message(describeError(error, "Could not complete this invoice action. Try again after Preprod updates."));
  }
});

get<HTMLFormElement>("terms").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || submitted) return;
  const button = get<HTMLButtonElement>("submit-terms");
  button.disabled = true;
  setBusy(true);
  message("Building the buyer approval…");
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
    const marker = invoiceMarker(terms);
    const invoiceBook = book;
    await send(tx, () => advance(4, tx.txHash), async () => (await invoiceBook.find(marker))?.input.txHash === tx.txHash);
  } catch (error) {
    message(describeError(error, "Could not complete this invoice action. Try again after Preprod updates."));
  } finally {
    button.disabled = false;
    setBusy(false);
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
  if (busy || submitted) return;
  const button = get<HTMLButtonElement>("pool-submit");
  button.disabled = true;
  setBusy(true);
  message("Reading the pool and building the transaction…");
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
    const stage: Record<string, number> = { deposit: 3, draw: 5, pay: 6, close: 7, withdraw: 8 };
    const activePool = pool;
    await send(tx, () => advance(stage[action], tx.txHash), async () => (await activePool.read()).utxo.input.txHash === tx.txHash);
  } catch (e) {
    message(describeError(e, "Could not complete this transaction. Try again after Preprod updates."));
  } finally {
    button.disabled = false;
    setBusy(false);
  }
});

function generateWords(): string[] {
  const generated = MeshWallet.brew(false, 256);
  return Array.isArray(generated) ? generated : generated.split(/\s+/);
}
async function createBrowserWallet(words = generateWords()) {
  const created = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider,
    key: { type: "mnemonic", words } });
  await created.init();
  return created;
}
let burner: MeshWallet | undefined;
async function selectBurner() {
  if (busy) return;
  setBusy(true);
  message("Connecting to Cardano Preprod…");
  try {
    await requirePreprod();
    if (!burner) {
      const key = "invoiceflow.preprod.burner";
      const words = sessionStorage.getItem(key)?.split(" ") ?? generateWords();
      burner = await createBrowserWallet(words);
      sessionStorage.setItem(key, words.join(" "));
    }
    wallet = burner;
    const address = await burner.getChangeAddress();
    advance(0);
    message("Preprod test wallet selected. Use test assets only. Address " + address);
    try {
      const balance = (await provider.fetchAddressUTxOs(address)).reduce((total, out) =>
        total + BigInt(out.output.amount.find(asset => asset.unit === "lovelace")?.quantity ?? 0), 0n);
      if (balance >= minimumDemoAda) {
        advance(1);
        message("The buyer wallet already has enough test ADA. You can prepare the live demo.");
      }
    } catch {
      // New wallets can return no address history until first funded.
    }
  } catch {
    message("The test wallet could not reach Preprod. Use Create test wallet to retry, or verify the published settlement.");
  } finally {
    setBusy(false);
  }
}
async function requestFaucet() {
  if (!burner || busy || submitted) return;
  setBusy(true);
  message("Requesting test ADA from the faucet…");
  try {
    const response = await fetch("/api/faucet", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: await burner.getChangeAddress() }),
    });
    const result = await response.json();
    if (!response.ok) {
      message(result.error ?? "The test ADA faucet could not fund this wallet.");
      return;
    }
    const address = await burner.getChangeAddress();
    submitted = { hash: result.hash, complete: () => advance(1, result.hash), indexed: async () =>
      (await provider.fetchAddressUTxOs(address)).some(out => out.input.txHash === result.hash) };
    showTransaction(result.hash);
    message("Test ADA sent. Waiting for Preprod confirmation. Transaction " + result.hash);
    await confirmSubmitted();
  } catch {
    message("The test ADA faucet is unavailable. Try again later.");
  } finally {
    setBusy(false);
  }
}

function showEvidence(target: HTMLElement, title: string, fields: [string, string][], transaction?: string) {
  const heading = document.createElement("p");
  heading.className = "evidence-state";
  heading.textContent = title;
  const ledger = document.createElement("dl");
  ledger.className = "ledger evidence-ledger";
  for (const [label, value] of fields) {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    row.append(term, description);
    ledger.append(row);
  }
  target.replaceChildren(heading, ledger);
  if (transaction) {
    const link = document.createElement("a");
    link.href = "https://preprod.cexplorer.io/tx/" + transaction;
    link.textContent = "View closing transaction ↗";
    target.append(link);
  }
}

const page = location.pathname.replace(/\/$/, "");
if (page === "/status" || page === "/verify-receipts") {
  get("homepage").hidden = true;
  get("verification").hidden = false;
  const receiptPage = page === "/verify-receipts";
  get("verification-title").textContent = receiptPage ? "Verify v1 full-repayment settlement" : "Network and v1 deployment status";
  get("verification-intro").textContent = receiptPage
    ? "Original v1 deployment: read the transaction outputs and recompute who received the buyer’s payment."
    : "Check the network and original v1 policy IDs. The Two-pool proof page shows the separate v2 deployment.";
  get("verify").textContent = receiptPage ? "Verify published scenario" : "Check Preprod";
  get("verify").addEventListener("click", async () => {
    const button = get<HTMLButtonElement>("verify");
    button.disabled = true;
    const result = get("verification-result");
    result.textContent = "Reading Cardano Preprod…";
    try {
      await requirePreprod();
      const { publishedSettlement } = await import("./published-settlement.js");
      if (receiptPage) {
        const { verifySettlement } = await import("../src/receipt.js");
        const checked = await verifySettlement(provider, publishedSettlement);
        const values = checked.actual;
        showEvidence(result, "Confirmed settlement · TEST_USD units", [
          ["Lender credited", values.lender.toLocaleString("en-US")],
          ["Supplier at settlement", values.supplier.toLocaleString("en-US")],
          ["Protocol fee", values.fee.toLocaleString("en-US")],
          ["Reserve remaining", values.reserve.toLocaleString("en-US")],
        ], publishedSettlement.close);
      } else {
        showEvidence(result, "Cardano Preprod · network magic 1", [
          ["Invoice policy", book?.policy ?? publishedSettlement.invoicePolicy],
          ["Pool policy", pool?.policy ?? publishedSettlement.poolPolicy],
        ]);
      }
    } catch {
      result.textContent = "Could not verify this result on Preprod. Try again or check the published transaction in the explorer.";
    } finally {
      button.disabled = false;
    }
  });
  if (!receiptPage) get("verify").click();
}

async function prepareDemo() {
  if (!burner || busy || submitted) return;
  setBusy(true);
  message("Checking the funded buyer wallet…");
  try {
    await requirePreprod();
    const [supplier, lender] = await Promise.all([createBrowserWallet(), createBrowserWallet()]);
    const { openJudgeSession } = await import("./judge-session.js");
    const session = await openJudgeSession(provider, burner, supplier, lender, status => {
      const hash = status.match(/[a-f0-9]{64}$/)?.[0];
      if (hash) showTransaction(hash);
      message(status + " · Waiting for Preprod…");
    });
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
    advance(2);
    message("Demo ready. The three wallets and pool are confirmed on Preprod.");
  } catch (error) {
    message(error instanceof Error && /^(Wait for test ADA|Request test ADA|Preprod confirmation)/.test(error.message)
      ? error.message : "Could not finish demo setup. Check the last transaction on Preprod before retrying.");
  } finally {
    setBusy(false);
  }
}

nextButton.addEventListener("click", async () => {
  if (busy) return;
  if (submitted) {
    setBusy(true);
    message("Checking Preprod confirmation…");
    try { await confirmSubmitted(); } finally { setBusy(false); }
    return;
  }
  if (step < 3) {
    await [selectBurner, requestFaucet, prepareDemo][step]();
    return;
  }
  const plan = [
    { role: "Lender", action: "deposit", amount: "1000000" },
    { role: "Buyer", action: "accept" },
    { role: "Supplier", action: "draw" },
    { role: "Buyer", action: "pay", amount: "1000000" },
    { role: "Supplier", action: "close" },
    { role: "Lender", action: "withdraw", amount: "1000000" },
  ][step - 3];
  if (!plan) return;
  document.querySelector<HTMLButtonElement>(`[data-role="${plan.role}"]`)?.click();
  if (plan.action === "accept") {
    get<HTMLFormElement>("terms").requestSubmit();
  } else {
    get<HTMLSelectElement>("pool-action").value = plan.action;
    get<HTMLInputElement>("amount").value = plan.amount ?? "";
    get<HTMLFormElement>("pool-form").requestSubmit();
  }
});
renderStep();

if (page === "/shared-financing") {
  import("./shared-financing-view.js").then(({ mountSharedFinancing }) =>
    mountSharedFinancing(provider, requirePreprod, () => wallet)
  ).catch(() => { get("status").textContent = "The shared financing view could not load. Refresh to retry."; });
}
