import {
  BlockfrostProvider,
  type BrowserWallet,
  type MeshWallet,
} from "@meshsdk/core";
import manifest from "./shared-evidence.json";
import { ReceivableContract } from "../src/receivable-contract.js";
import { ReceivablePool } from "../src/receivable-pool.js";

const rows = manifest as any[];
const deployment = rows[0];
const number = (n: string | number | bigint) =>
  BigInt(n).toLocaleString("en-US");
const explorer = (hash: string) =>
  "https://preprod.cardanoscan.io/transaction/" + hash;
export async function mountSharedFinancing(
  provider: BlockfrostProvider,
  requirePreprod: () => Promise<void>,
  getWallet: () => BrowserWallet | MeshWallet | undefined,
) {
  document.getElementById("homepage")!.hidden = true;
  document.body.classList.add("shared-route");
  document.title = "Two pools, one invoice · InvoiceFlow";
  const root = document.createElement("section");
  root.className = "shared-page";
  root.innerHTML = `
    <a class="shared-back-link" href="/">← Back to InvoiceFlow</a>
    <p class="label shared-eyebrow">CARDANO PREPROD · RECORDED WALKTHROUGH</p>
    <h1>Two pools.<br>One invoice limit.</h1>
    <p class="lede">See two pools fund one invoice, then follow repayment back to lenders.</p>
    <p class="shared-recorded-note"><span aria-hidden="true">○</span> Recorded testnet evidence · No wallet needed</p>
    <div class="scenario-tabs" role="group" aria-label="Repayment scenario">
      <button data-scenario="full" aria-pressed="true" aria-label="Full repayment">Full<span class="scenario-long"> repayment</span></button>
      <button data-scenario="partial" aria-pressed="false" aria-label="Partial repayment">Partial<span class="scenario-long"> repayment</span></button>
      <button data-scenario="default" aria-pressed="false" aria-label="Buyer default"><span class="scenario-long">Buyer </span>default</button>
    </div>
    <p id="shared-scenario-note" class="shared-scenario-note"></p>
    <div class="shared-grid">
      <article class="action-sheet shared-step" aria-labelledby="shared-step-title"><div class="shared-step-top"><p class="label" id="shared-step-label"></p><span class="shared-unit">TEST_USD units</span></div><div class="shared-step-track" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div><h2 id="shared-step-title" tabindex="-1"></h2><p id="shared-step-detail"></p>
        <p class="shared-capacity-label">Lifetime financing capacity</p>
        <div class="capacity-bar" role="meter" aria-label="Lifetime financing capacity" aria-valuemin="0" aria-valuemax="800000"><span></span></div>
        <p id="shared-capacity"></p><dl class="ledger" id="shared-amounts"></dl>
        <div class="actions shared-step-actions"><button class="secondary" id="shared-back">← Previous</button><button id="shared-next">Next step →</button></div>
        <a id="shared-tx" target="_blank" rel="noopener noreferrer">View confirmed transaction ↗</a>
      </article>
      <aside class="action-sheet shared-proof" aria-labelledby="shared-proof-title">
        <p class="label">CHECK THE EVIDENCE</p><h2 id="shared-proof-title">Verify the recorded run</h2>
        <p>Recompute payouts from confirmed Preprod transactions. This check sends no transactions.</p>
        <div class="shared-proof-stats"><div><strong>6</strong><span>settlements</span></div><div><strong>15</strong><span>LP redemptions</span></div></div>
        <button id="shared-verify">Verify on Preprod</button><p id="shared-verification" data-state="idle" role="status" aria-live="polite">Not checked in this session.</p>
        <details class="shared-explanation"><summary>How the two pools share capacity</summary><div>
          <p>Pool A advances 500,000 units and pool B advances 300,000. Each draw consumes the same invoice state, enforcing one 800,000-unit lifetime limit.</p>
          <p>The supplier receives 720,000 units. Another 80,000 stays as holdback, alongside 40,000 of dedicated reserve.</p>
          <p>Draws on this invoice serialize. Separate invoice and pool pairs can proceed concurrently.</p>
          <p>These are synthetic invoices and controlled test wallets. The walkthrough replays recorded evidence; it does not create a new loan.</p>
        </div></details>
      </aside>
    </div>
    <section class="how"><h2>What this demonstrates</h2><div class="explain">
      <article><h3>Execution</h3><p>Atomic pool and invoice transitions, on-chain utilization quotes and exact loss allocation.</p></article>
      <article><h3>Concurrency</h3><p>One winner for a shared capacity output. Two successes for independent invoice and pool pairs.</p></article>
      <article><h3>Tools</h3><p>Built with cardano-init; ContractsLibrary Settings and authorization compose with the Aiken validators.</p></article>
    </div><p>ERP imports, collection partners, insurance, queued redemptions, secondary participations, DAO disputes and vesting remain roadmap. No partner integration or production readiness is claimed.</p></section>
    <section class="how"><h2>Reserve recovery, separately versioned</h2><p>A new recovery deployment refunds dedicated reserve when an invoice expires without funding. The buyer receives the reserve; the terminal marker and minimum ADA remain locked to preserve identity. Older deployments cannot gain this transition.</p><a href="https://preprod.cardanoscan.io/transaction/336c42135203674e62402b2462680f587b786946a285a2be75c26d91ec34f6fd" target="_blank" rel="noopener noreferrer">View the confirmed 40,000-unit reserve refund ↗</a></section>
    <section class="how"><h2>Settings snapshots, separately versioned</h2><p>A separate pool version records the complete credit Settings applied to each draw. A delayed change lowers the per-pool credit cap from 800,000 to 300,000 and changes the origination fee from 1% to 2%. The earlier draw keeps its original snapshot. The walkthrough above uses the original market pools.</p><p><a href="https://preprod.cardanoscan.io/transaction/8238d96942f5427d3b76e90d5aef22c24044fb4f10716a24e680adfda675e095" target="_blank" rel="noopener noreferrer">Draw before activation ↗</a> · <a href="https://preprod.cardanoscan.io/transaction/08815fd4e43397a945204634a79094e4047697656c2593962466cf4899f8d8a8" target="_blank" rel="noopener noreferrer">Draw after activation ↗</a></p><a href="https://github.com/datharnu/Debit-rails/blob/main/RUBRIC_MAP.md#settings-snapshot-extension-call-site-map" target="_blank" rel="noopener noreferrer">Inspect library call sites and verification commands ↗</a></section>
    <details id="shared-operator"><summary>Connected-wallet market controls</summary>
      <p>Use a deployment you control. The recorded deployment is empty and its invoices are terminal. Its wallets are not supplied to this browser.</p>
      <label>Deployment configuration (public JSON)<textarea id="shared-config" rows="5" spellcheck="false"></textarea></label>
      <button id="shared-load" class="secondary">Load deployment</button><button id="shared-refresh" class="secondary">Read pool and invoice state</button>
      <p id="shared-live-state" role="status"></p>
      <form id="shared-form"><label>Invoice marker<input id="shared-marker" pattern="[0-9a-f]{64}" placeholder="64 hexadecimal characters"></label>
      <label>Pool<select id="shared-pool"><option value="0">Pool A</option><option value="1">Pool B</option></select></label>
      <label>Action<select id="shared-action"><option value="deposit">Deposit liquidity</option><option value="draw">Draw a partial advance</option><option value="pay">Repay invoice</option><option value="close">Settle invoice</option><option value="collect">Collect pool claim</option><option value="withdraw">Redeem LP shares</option><option value="expire">Refund expired unfunded invoice (recovery version)</option></select></label>
      <label>Raw TEST_USD units or LP shares<input id="shared-units" inputmode="numeric" pattern="[0-9]+" value="300000"></label>
      <button>Review transaction</button></form>
      <p id="shared-operation" role="status" aria-live="polite"></p><button id="shared-recheck" class="secondary" hidden>Check pending transaction</button>
    </details>`;
  document.getElementById("content")!.append(root);
  const el = <T extends HTMLElement>(id: string) =>
    root.querySelector<T>("#" + id)!;
  let scenario = "full",
    step = 0;
  function render() {
    const funded = rows.find(
      (r) => r.stage === "funded" && r.scenario === scenario,
    );
    const settlement = rows.find(
      (r) => r.stage === "settlement" && r.label === scenario,
    );
    const claim = settlement.expected.claims;
    const redeem = rows.find((r) => r.stage === scenario + "-redeem-a-second");
    const stages = [
      [
        "Buyer approves",
        "A 1,000,000-unit invoice is approved with a lifetime principal limit of 800,000.",
        funded.acceptance,
        0,
        [
          ["Face", "1000000"],
          ["Principal limit", "800000"],
        ],
      ],
      [
        "Pool A advances",
        "500,000 leaves pool A. The supplier receives 450,000; 50,000 stays in holdback.",
        funded.drawA,
        500000,
        [
          ["Pool A principal", "500000"],
          ["Supplier received", "450000"],
        ],
      ],
      [
        "Pool B advances",
        "300,000 leaves pool B. The shared invoice now has no remaining capacity.",
        funded.drawB,
        800000,
        [
          ["Pool B principal", "300000"],
          ["Total supplier proceeds", "720000"],
        ],
      ],
      [
        scenario === "default" ? "Buyer pays nothing" : "Buyer repays",
        scenario === "full"
          ? "Full payment permits immediate settlement."
          : "Short payment or default can settle only after maturity.",
        settlement.payment ?? settlement.close,
        800000,
        [
          [
            "Buyer repayment",
            scenario === "full"
              ? "1000000"
              : scenario === "partial"
                ? "600000"
                : "0",
          ],
          ["Dedicated reserve", "40000"],
        ],
      ],
      [
        "Invoice settles",
        "Pooled claims receive their exact allocation in tagged receipts. Shortfall uses holdback, then reserve, then lender capital.",
        settlement.close,
        800000,
        [
          ["Pool A claim paid", claim[0].paid],
          ["Pool B claim paid", claim[1].paid],
          ["Protocol fee", settlement.expected.fee],
          ["Contracted claim loss", settlement.expected.lenderLoss],
        ],
      ],
      [
        "Pools collect",
        "Each pool consumes its tagged receipt and authentic terminal invoice evidence. Collection credits available cash and clears its loan.",
        settlement.collections[0].tx,
        800000,
        [
          ["Pool A available", settlement.collections[0].availableAfter],
          ["Pool B available", settlement.collections[1].availableAfter],
        ],
      ],
      [
        "Lenders redeem",
        "All LP shares are redeemed. Both pools finish with zero cash, zero shares and no loan. Settlement never reopens this invoice's capacity.",
        redeem.tx,
        800000,
        [
          ["Remaining pool cash", "0"],
          ["Remaining LP shares", "0"],
        ],
      ],
    ] as const;
    const [title, detail, hash, used, amounts] = stages[step];
    el("shared-scenario-note").textContent =
      scenario === "full"
        ? "Buyer repays 1,000,000 · No lender loss"
        : scenario === "partial"
          ? "Buyer repays 600,000 · Holdback and reserve absorb shortfall"
          : "Buyer repays 0 · Lenders absorb the remaining loss";
    root
      .querySelectorAll<HTMLElement>(".shared-step-track span")
      .forEach((item, index) => {
        item.dataset.state =
          index < step ? "complete" : index === step ? "current" : "upcoming";
      });
    el("shared-step-label").textContent =
      `STEP ${step + 1} OF ${stages.length} · ${scenario.toUpperCase()}`;
    el("shared-step-title").textContent = title;
    el("shared-step-detail").textContent = detail;
    const usedLabel = document.createElement("strong"),
      remainingLabel = document.createElement("span");
    usedLabel.textContent = `${number(used)} / 800,000 used`;
    remainingLabel.textContent = `${number(800000 - used)} remaining`;
    el("shared-capacity").replaceChildren(usedLabel, remainingLabel);
    const bar = root.querySelector<HTMLElement>(".capacity-bar")!;
    bar.setAttribute("aria-valuenow", String(used));
    bar.firstElementChild!.setAttribute("style", `width:${used / 8000}%`);
    el("shared-amounts").replaceChildren(
      ...amounts.map(([label, value]) => {
        const row = document.createElement("div"),
          dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = number(value);
        row.append(dt, dd);
        return row;
      }),
    );
    el<HTMLAnchorElement>("shared-tx").href = explorer(hash);
    el<HTMLButtonElement>("shared-back").disabled = step === 0;
    el<HTMLButtonElement>("shared-next").textContent =
      step === stages.length - 1 ? "Restart ↺" : "Next step →";
  }
  function moveTo(next: number) {
    step = next;
    render();
    if (matchMedia("(max-width: 760px)").matches) {
      const card = root.querySelector<HTMLElement>(".shared-step")!;
      if (card.getBoundingClientRect().top < 0)
        card.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }
  el("shared-back").onclick = () => moveTo(Math.max(0, step - 1));
  el("shared-next").onclick = () => moveTo(step === 6 ? 0 : step + 1);
  root.querySelectorAll<HTMLButtonElement>("[data-scenario]").forEach(
    (button) =>
      (button.onclick = () => {
        scenario = button.dataset.scenario!;
        step = 0;
        root
          .querySelectorAll("[data-scenario]")
          .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
        render();
      }),
  );
  el("shared-verify").onclick = async () => {
    const button = el<HTMLButtonElement>("shared-verify"),
      result = el("shared-verification");
    button.disabled = true;
    button.textContent = "Verifying…";
    button.setAttribute("aria-busy", "true");
    result.dataset.state = "loading";
    result.textContent =
      "Reading confirmed Preprod transactions… This may take a minute.";
    try {
      await requirePreprod();
      const { verifyPoolReplay } = await import("../src/pool-receipt.js");
      const checked = await verifyPoolReplay(provider, rows, "preprod");
      result.dataset.state = "success";
      result.textContent = `Verified: ${checked.settlements.length} settlements · ${checked.redemptions} LP redemptions · race and independent invoices · zero open loans or financed invoices.`;
    } catch (error) {
      result.dataset.state = "error";
      console.error("Shared receipt verification failed", error);
      result.textContent =
        "Live verification could not complete. Recorded values remain visible; check the explorer links or retry. A provider outage is not a verified result.";
    } finally {
      button.disabled = false;
      button.setAttribute("aria-busy", "false");
      button.textContent =
        result.dataset.state === "error"
          ? "Retry verification"
          : "Verify on Preprod";
    }
  };
  render();
  await mountOperator();
  async function mountOperator() {
    const config = el<HTMLTextAreaElement>("shared-config"),
      status = el("shared-operation"),
      pendingKey = "invoiceflow-shared-pending";
    config.value = JSON.stringify(
      { ...deployment, validator: "receivable_market.mint" },
      null,
      2,
    );
    let book: ReceivableContract,
      pools: ReceivablePool[],
      addresses: Record<string, string>;
    let busy = false;
    function load() {
      const d = JSON.parse(config.value);
      const version = d.validator ?? "receivable_market.mint";
      if (
        !["receivable_market.mint", "receivable_recovery.mint"].includes(
          version,
        )
      )
        throw new Error("Unknown market validator version.");
      book = new ReceivableContract(d.book, provider, "preprod", version);
      book.reference = d.bookReference;
      pools = d.pools.map((p: any) => {
        const pool = new ReceivablePool(p.deployment, provider, "preprod");
        pool.reference = p.reference;
        return pool;
      });
      if (
        pools.length !== 2 ||
        pools.some(
          (p) =>
            p.deployment.book !== book.policy || p.currency !== book.currency,
        )
      )
        throw new Error(
          "Configuration must bind two pools to this market and currency.",
        );
      addresses = Object.fromEntries(
        Object.values(d.actors ?? {}).map((a: any) => [a.key, a.address]),
      );
      pools.forEach((p) => (addresses["01" + p.policy] = p.address));
      el("shared-live-state").textContent =
        "Loaded market " +
        book.policy +
        ". Refresh on the next action; the protocol enforces wallet authorization.";
    }
    el("shared-load").onclick = () => {
      try {
        load();
        status.textContent = "Configuration loaded.";
      } catch {
        status.textContent = "Invalid public deployment configuration.";
      }
    };
    load();
    el("shared-refresh").onclick = async () => {
      try {
        await requirePreprod();
        const states = await Promise.all(pools.map((pool) => pool.read()));
        let text = states
          .map(
            ({ state }, i) =>
              `Pool ${i === 0 ? "A" : "B"}: ${number(state.available)} available, ${number(state.shares)} shares, ${state.loan ? "active loan" : "idle"}`,
          )
          .join(" · ");
        const marker = el<HTMLInputElement>("shared-marker").value;
        if (/^[a-f0-9]{64}$/.test(marker)) {
          const state = book.decode(await book.find(marker));
          const used = state.claims.reduce((sum, c) => sum + c.principal, 0n);
          text += ` · Invoice ${state.closed ? "terminal" : "open"}: ${number(used)} / ${number(state.terms.limit)} principal, ${number(state.terms.limit - used)} remaining`;
        }
        el("shared-live-state").textContent = text;
      } catch {
        el("shared-live-state").textContent =
          "Could not read current state. Check the deployment and provider before signing.";
      }
    };
    function pending() {
      try {
        return JSON.parse(sessionStorage.getItem(pendingKey) ?? "null");
      } catch {
        return null;
      }
    }
    const check = el<HTMLButtonElement>("shared-recheck");
    check.hidden = !pending();
    check.onclick = async () => {
      const p = pending();
      if (!p) return;
      check.disabled = true;
      try {
        await requirePreprod();
        const outputs = await provider.fetchUTxOs(p.hash);
        if (!outputs.length) throw new Error();
        sessionStorage.removeItem(pendingKey);
        check.hidden = true;
        status.textContent =
          "Confirmed " +
          p.hash +
          ". Reload the current state before the next action.";
      } catch {
        try {
          const response = await fetch("/chain/txs/" + p.hash);
          if (response.status === 404 && Array.isArray(p.inputs)) {
            let spent = false;
            for (const input of p.inputs) {
              const history = await provider.get(
                "txs/" + input.txHash + "/utxos",
              );
              if (
                history.outputs.some(
                  (output: any) =>
                    output.output_index === input.outputIndex &&
                    output.consumed_by_tx,
                )
              )
                spent = true;
            }
            if (
              spent &&
              window.confirm(
                "A required input was consumed elsewhere, so this transaction cannot land. Clear this attempt and re-read current state?",
              )
            ) {
              sessionStorage.removeItem(pendingKey);
              check.hidden = true;
              status.textContent =
                "Invalidated attempt cleared. Re-read the current state before building again.";
              return;
            }
          }
        } catch {
          /* Unknown status must keep the pending guard. */
        }
        status.textContent =
          "Confirmation not found yet. Do not resubmit blindly; inspect the recorded transaction in the explorer.";
      } finally {
        check.disabled = false;
      }
    };
    el<HTMLFormElement>("shared-form").onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      if (pending()) {
        status.textContent =
          "Check the pending transaction before building another.";
        return;
      }
      busy = true;
      const button =
        el<HTMLFormElement>("shared-form").querySelector("button")!;
      button.disabled = true;
      try {
        await requirePreprod();
        const wallet = getWallet();
        if (!wallet)
          throw new Error(
            "Connect a Preprod wallet using the header button first.",
          );
        const address = await wallet.getChangeAddress(),
          index = Number(el<HTMLSelectElement>("shared-pool").value),
          pool = pools[index];
        const action = el<HTMLSelectElement>("shared-action").value,
          amount = BigInt(el<HTMLInputElement>("shared-units").value || "0"),
          marker = el<HTMLInputElement>("shared-marker").value;
        if (
          ["draw", "pay", "close", "collect", "expire"].includes(action) &&
          !/^[0-9a-f]{64}$/.test(marker)
        )
          throw new Error("Enter a 64-character invoice marker.");
        const invoice = ["draw", "pay", "close", "collect", "expire"].includes(
          action,
        )
          ? await book.find(marker)
          : undefined;
        let tx;
        if (action === "deposit")
          tx = await pool.deposit(wallet, address, amount);
        else if (action === "withdraw")
          tx = await pool.withdraw(wallet, address, amount);
        else if (action === "draw")
          tx = (await pool.draw(wallet, book, invoice!, amount, address)).tx;
        else if (action === "pay")
          tx = await book.payment(wallet, invoice!, amount);
        else if (action === "close")
          tx = await book.close(wallet, invoice!, addresses);
        else if (action === "collect")
          tx = await pool.collect(wallet, book, invoice!);
        else
          tx = await book.expire(
            wallet,
            invoice!,
            addresses[book.deployment.buyer],
          );
        if (
          !window.confirm(
            `Review ${action} on Preprod. Amount/shares: ${amount}. Market: ${book.policy}. Your wallet will show the exact transaction before signing.`,
          )
        ) {
          status.textContent = "Review cancelled. Nothing submitted.";
          return;
        }
        status.textContent = "Review the transaction in your wallet…";
        await tx.sign({
          signers: [
            {
              signTx: (cbor: string, partial?: boolean) =>
                wallet.signTx(cbor, partial),
            },
          ],
        });
        sessionStorage.setItem(
          pendingKey,
          JSON.stringify({
            hash: tx.txHash,
            action,
            inputs: [...tx.inputs, ...(tx.collateral?.inputs ?? [])].map(
              (i) => ({ txHash: i.txHash, outputIndex: i.outputIndex }),
            ),
          }),
        );
        check.hidden = false;
        await tx.submit();
        status.textContent =
          "Submitted " +
          tx.txHash +
          ". Check confirmation before another action.";
      } catch (error) {
        status.textContent =
          error instanceof Error && error.message.length < 200
            ? error.message
            : "The action could not complete. Inspect any pending transaction before retrying.";
      } finally {
        busy = false;
        button.disabled = false;
      }
    };
  }
}
