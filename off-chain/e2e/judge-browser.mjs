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
  await page.goto(base + "/status");
  await page.getByText("Cardano Preprod · network magic 1").waitFor();
  await page.getByText(/Invoice policy [a-f0-9]{56}/).waitFor();
  await page.getByRole("button", { name: "Create test wallet" }).click();
  const status = page.locator("#status");
  await status.filter({ hasText: /Preprod test wallet selected/ }).waitFor();
  const address = (await status.textContent()).match(/addr_test1[a-z0-9]+/)?.[0];
  assert.ok(address, "Expected an extension-free Preprod address");
  await page.reload();
  await page.getByRole("button", { name: "Create test wallet" }).click();
  await status.filter({ hasText: address }).waitFor();
  for (const role of ["Buyer", "Supplier", "Lender / Pool"]) {
    const tab = page.getByRole("button", { name: role, exact: true });
    await tab.click();
    assert.equal(await tab.getAttribute("aria-pressed"), "true");
  }
  if (process.env.JUDGE_FUNDED_E2E === "1") {
    async function confirm(pattern) {
      await status.filter({ hasText: pattern }).waitFor({ timeout: 90_000 });
      const hash = (await status.textContent()).match(/(?:Submitted |Transaction )([a-f0-9]{64})/i)?.[1];
      assert.ok(hash, "Expected a submitted Preprod transaction hash");
      const deadline = Date.now() + 240_000;
      while (Date.now() < deadline) {
        if ((await page.request.get(base + "/chain/txs/" + hash + "/utxos")).ok()) return;
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
      throw new Error("Preprod did not confirm " + hash);
    }
    async function poolAction(role, action, amount) {
      await page.getByRole("button", { name: role, exact: true }).click();
      await page.locator("#pool-action").selectOption(action);
      if (amount) await page.locator("#amount").fill(amount);
      await page.locator("#pool-submit").click();
      await confirm(/^Submitted /);
    }
    const fundingResponse = page.waitForResponse(response => response.url().endsWith("/api/faucet") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Request test ADA" }).click();
    const faucet = await fundingResponse;
    const funding = await faucet.json();
    assert.ok(faucet.ok(), "Faucet HTTP " + faucet.status() + " · " + funding.error);
    await confirm(/Test ADA sent/);
    await page.getByRole("button", { name: "Set up three demo roles" }).click();
    await status.filter({ hasText: "Demo ready" }).waitFor({ timeout: 1_500_000 });
    await poolAction("Lender / Pool", "deposit", "1000000");
    await page.getByRole("button", { name: "Buyer", exact: true }).click();
    await page.locator("#submit-terms").click();
    await confirm(/^Submitted /);
    await poolAction("Supplier", "draw");
    await poolAction("Buyer", "pay", "1000000");
    await poolAction("Supplier", "close");
    await poolAction("Lender / Pool", "withdraw", "1000000");
    console.log("Funded Preprod buyer, supplier and lender lifecycle passed.");
  }
  await page.getByRole("link", { name: "Verify receipts" }).click();
  await page.getByRole("button", { name: "Verify published scenario" }).click();
  await page.getByText(/Confirmed settlement/).waitFor();
  for (const value of ["800140", "271825", "8035", "20000"])
    assert.match(await page.locator("#verification-result").textContent(), new RegExp(value));
  console.log("Extension-free wallet, role navigation and public Preprod receipt passed.");
} catch (error) {
  const [page] = browser.contexts()[0]?.pages() ?? [];
  if (page) console.error(await page.locator("#status").textContent().catch(() => ""));
  throw error;
} finally {
  await browser.close();
}
