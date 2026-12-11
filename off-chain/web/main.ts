import { BlockfrostProvider, BrowserWallet, deserializeDatum } from "@meshsdk/core";
import type { ConStr } from "@meshsdk/core";
import { InvoiceBook, invoiceMarker } from "../src/invoice.js";
import type { InvoiceDeployment, InvoiceTerms } from "../src/invoice.js";
import "./style.css";

declare const __CHAIN_CONFIGURED__: boolean;
declare const __PUBLIC_DEPLOYMENT__: string;

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const message = (text: string) => { get("status").textContent = text; };
const provider = new BlockfrostProvider("/chain");
const connection = get<HTMLSelectElement>("wallet");
let wallet: BrowserWallet | undefined;
let book: InvoiceBook | undefined;
let role = "Supplier";

try {
  if (!__CHAIN_CONFIGURED__) throw new Error("Add your Demeter Preprod port key to .env.local to enable chain access.");
  if (!__PUBLIC_DEPLOYMENT__) throw new Error("Add the public InvoiceFlow Preprod deployment to enable invoice access.");
  book = new InvoiceBook(JSON.parse(__PUBLIC_DEPLOYMENT__) as InvoiceDeployment, provider, "preprod");
  get("deployment-status").textContent = `Policy ${book.policy}`;
} catch (error) {
  get("deployment-status").textContent = error instanceof Error ? error.message : String(error);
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
    if (!connection.value) throw new Error("Select an installed CIP-30 wallet.");
    const candidate = await BrowserWallet.enable(connection.value);
    if (await candidate.getNetworkId() !== 0) throw new Error("Switch the wallet to Cardano Preprod.");
    wallet = candidate;
    const walletAddress = await candidate.getChangeAddress();
    get("connect").textContent = walletAddress.slice(0, 16) + "…";
    message("Testnet wallet connected. Review the network and transaction in your wallet before signing.");
  } catch (error) {
    wallet = undefined;
    message(error instanceof Error ? error.message : String(error));
  }
});

const captions: Record<string, [string, string]> = {
  Supplier: ["Find an invoice", "Look up the current state by its invoice marker."],
  Buyer: ["Accept a payable", "Sign an immutable set of financing terms with the allowlisted buyer wallet."],
  Lender: ["Fund an accepted payable", "Use the named financier wallet to pay the signed advance."],
  Admin: ["Deployment", "Verify invoice state under the current deployment. Settings authority is managed through the ContractsLibrary CLI."],
};
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-role]")) {
  button.addEventListener("click", () => {
    role = button.dataset.role!;
    document.querySelectorAll("[data-role]").forEach((item) =>
      item.setAttribute("aria-pressed", String(item === button)));
    const [title, description] = captions[role];
    get("role-title").textContent = title;
    get("role-description").textContent = description;
    get("terms").hidden = role !== "Buyer" && role !== "Lender";
    get("supplier-input").hidden = role !== "Lender";
    get("submit-terms").textContent = role === "Buyer" ? "Sign buyer acceptance" : "Sign funding transaction";
    message("");
  });
}

get<HTMLFormElement>("lookup").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    if (!book) throw new Error("Preprod deployment is unavailable.");
    const id = get<HTMLInputElement>("marker").value.toLowerCase();
    const invoice = await book.find(id);
    if (!invoice?.output.plutusData) throw new Error("Invoice not found at this deployment.");
    const datum = deserializeDatum<ConStr>(invoice.output.plutusData);
    message(`${Number(datum.constructor) === 2 ? "Funded" : "Accepted"} · ${invoice.input.txHash}#${invoice.input.outputIndex}`);
  } catch (error) {
    message(error instanceof Error ? error.message : String(error));
  }
});

get<HTMLFormElement>("terms").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = get<HTMLButtonElement>("submit-terms");
  button.disabled = true;
  try {
    if (!wallet || !book) throw new Error("Connect a Preprod wallet and configure the deployment first.");
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const raw = JSON.parse(String(data.get("terms")));
    const terms: InvoiceTerms = { ...raw, face: BigInt(raw.face), advance: BigInt(raw.advance) };
    const tx = role === "Buyer"
      ? await book.accept(wallet, terms)
      : await book.fund(wallet, terms, String(data.get("supplierAddress")));
    await tx.sign();
    await tx.submit();
    message(`Submitted ${tx.txHash}. Invoice marker ${invoiceMarker(terms)}.`);
  } catch (error) {
    message(error instanceof Error ? error.message : String(error));
  } finally {
    button.disabled = false;
  }
});
