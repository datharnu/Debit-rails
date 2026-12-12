import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.JUDGE_URL ?? "http://127.0.0.1:4173";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
});
try {
  const page = await browser.newPage();
  await page.goto(base + "/");
  await page.getByRole("heading", { name: "Turn approved invoices into working capital." }).waitFor();
  await page.getByRole("button", { name: "Connect wallet", exact: true }).click();
  await page.getByRole("dialog", { name: "Connect a wallet" }).waitFor();
  await page.getByText(/No Cardano wallet extension was detected/).waitFor();
  await page.getByRole("button", { name: "Use the extension-free demo" }).click();
  const next = page.locator("#next-action");
  assert.equal(await next.textContent(), "Create test wallet");
  const status = page.locator("#status");
  async function createWallet() {
    await next.click();
    await page.getByRole("button", { name: "Request test ADA", exact: true }).last().waitFor();
    const address = (await status.textContent()).match(/addr_test1[a-z0-9]+/)?.[0];
    assert.ok(address, "Expected an extension-free Preprod address");
    return address;
  }
  const address = await createWallet();
  await page.reload();
  assert.equal(await createWallet(), address);
  if (process.env.JUDGE_FUNDED_E2E === "1") {
    const response = page.waitForResponse(r => r.url().endsWith("/api/faucet") && r.request().method() === "POST");
    await next.click();
    const funding = await response;
    const data = await funding.json();
    assert.ok(funding.ok(), "Faucet HTTP " + funding.status() + " · " + data.error);
    const labels = ["Prepare live demo", "Deposit as lender", "Approve as buyer", "Draw as supplier",
      "Repay as buyer", "Settle the invoice", "Redeem as lender"];
    for (const label of labels) {
      await next.filter({ hasText: label }).waitFor({ timeout: 1_500_000 });
      await next.click();
    }
    await page.getByRole("heading", { name: "Invoice run complete" }).waitFor({ timeout: 240_000 });
    console.log("Funded Preprod buyer, supplier and lender lifecycle passed.");
  }
  await page.locator("#advanced summary").click();
  for (const role of ["Buyer", "Supplier", "Lender / Pool"]) {
    const tab = page.getByRole("button", { name: role, exact: true });
    await tab.click();
    assert.equal(await tab.getAttribute("aria-pressed"), "true");
  }
  await page.getByRole("link", { name: "Status", exact: true }).click();
  await page.getByText("Cardano Preprod · network magic 1").waitFor();
  await page.getByText("Invoice policy", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Verify receipts", exact: true }).click();
  await page.getByRole("button", { name: "Verify published scenario" }).click();
  await page.getByText(/Confirmed settlement/).waitFor();
  for (const value of ["800,140", "271,825", "8,035", "20,000"])
    assert.match(await page.locator("#verification-result").textContent(), new RegExp(value));
  console.log("Homepage, wallet dialog, guided demo, role navigation and public Preprod receipt passed.");
} catch (error) {
  const [page] = browser.contexts()[0]?.pages() ?? [];
  if (page) console.error(await page.locator("#status").textContent().catch(() => ""));
  throw error;
} finally {
  await browser.close();
}
