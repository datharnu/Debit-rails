import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { expect, it } from "vitest";
import { mConStr0, serializeData } from "@meshsdk/core";
import { price } from "./economics.js";
import {
  addClaim,
  allocatePayment,
  settleReceivable,
  type FinancingClaim,
} from "./receivable-v2.js";

it("matches compiled Aiken against generated TypeScript allocation vectors", () => {
  const directory = mkdtempSync(join(tmpdir(), "invoiceflow-parity-"));
  try {
    const project = join(directory, "on-chain");
    cpSync(resolve("../on-chain"), project, { recursive: true });
    let seed = 1729n;
    const next = () => {
      seed = (seed * 48271n) % 2147483647n;
      return seed;
    };
    const cases: string[] = [];
    for (let count = 1; count <= 32; count++) {
      const claims = Array.from({ length: count }, (_, index) => ({
        id: String(index),
        lender: String(index),
        principal: 1n,
        lenderDue: next() * next() + 1n,
        feeDue: 0n,
        recourse: 0n,
      }));
      const total = claims.reduce((sum, claim) => sum + claim.lenderDue, 0n);
      for (const cash of [0n, 1n, total / 3n, total - 1n, total]) {
        const expected = allocatePayment(claims, cash).map(
          (claim) => claim.paid,
        );
        cases.push(
          `test vector_${cases.length}() { allocate([${claims.map((claim) => claim.lenderDue).join(",")}], ${cash}) == [${expected.join(",")}] }`,
        );
      }
    }
    const aikenClaim = (claim: FinancingClaim) =>
      `Claim { id: "${claim.id}", lender: "${claim.lender}", principal: ${claim.principal}, lender_due: ${claim.lenderDue}, fee_due: ${claim.feeDue}, recourse: ${claim.recourse} }`;
    let state = {
      face: 100000000n,
      limit: 100000000n,
      claims: [] as FinancingClaim[],
    };
    for (let index = 0; index < 32; index++) {
      const claim = {
        id: `claim${index}`,
        lender: `lender${index}`,
        principal: (next() % 10000n) + 1n,
        lenderDue: 10001n,
        feeDue: 1n,
        recourse: 0n,
      };
      const previous = `[${state.claims.map(aikenClaim).join(",")}]`;
      state = addClaim(state, claim);
      cases.push(
        `test append_${index}() { add_claim(Capacity { face: ${state.face}, limit: ${state.limit}, claims: ${previous} }, ${aikenClaim(claim)}) == Capacity { face: ${state.face}, limit: ${state.limit}, claims: [${state.claims.map(aikenClaim).join(",")}] } }`,
      );
    }
    const fixtureClaims: FinancingClaim[] = [
      {
        id: "11".repeat(32),
        lender: "22".repeat(28),
        principal: 500n,
        lenderDue: 510n,
        feeDue: 5n,
        recourse: 50n,
      },
      {
        id: "33".repeat(32),
        lender: "44".repeat(28),
        principal: 300n,
        lenderDue: 306n,
        feeDue: 3n,
        recourse: 30n,
      },
    ];
    for (const paid of [1000n, 600n, 0n]) {
      const result = settleReceivable(
        { face: 1000n, limit: 800n, claims: fixtureClaims },
        paid,
        40n,
      );
      cases.push(
        `test settlement_${paid}() { settle(${paid}, 80, 40, 816, 8) == Settlement { lender: ${result.lender}, protocol: ${result.fee}, supplier: ${result.supplier}, reserve: ${result.reserve}, recourse_loss: ${result.recourseLoss}, reserve_loss: ${result.reserveLoss}, lender_loss: ${result.lenderLoss} } }`,
      );
    }
    const encodedClaims = fixtureClaims.map((claim) =>
      mConStr0([
        claim.id,
        claim.lender,
        claim.principal,
        claim.lenderDue,
        claim.feeDue,
        claim.recourse,
      ]),
    );
    const aikenFixtureClaims = fixtureClaims.map(
      (claim) =>
        `Claim { id: #"${claim.id}", lender: #"${claim.lender}", principal: ${claim.principal}, lender_due: ${claim.lenderDue}, fee_due: ${claim.feeDue}, recourse: ${claim.recourse} }`,
    );
    const capacityCbor = serializeData(
      mConStr0([1000n, 800n, encodedClaims]),
      "Mesh",
    );
    const claimCbor = serializeData(encodedClaims[0], "Mesh");
    cases.push(
      `test capacity_encoding() { let raw: Data = Capacity { face: 1000, limit: 800, claims: [${aikenFixtureClaims.join(",")}] } serialise_data(raw) == #"${capacityCbor}" }`,
    );
    cases.push(
      `test claim_encoding() { let raw: Data = ${aikenFixtureClaims[0]} serialise_data(raw) == #"${claimCbor}" }`,
    );
    const pricing = {
      buyer: "22".repeat(28),
      paused: false,
      advanceBps: 8000n,
      exposureCap: 800000n,
      recourseBps: 1000n,
      originationBps: 100n,
      spreadShareBps: 2000n,
      base: 200n,
      slope1: 600n,
      slope2: 1500n,
      optimal: 8000n,
    };
    for (let index = 0; index < 32; index++) {
      const principal = (next() % 799990n) + 10n;
      const due = 7 * 86400000 + 1234;
      const expected = price(1000000n, principal, 1000000n, 0, due, pricing, {
        partial: true,
      });
      cases.push(
        `test partial_quote_${index}() { let curve = Curve { base: 200, slope1: 600, slope2: 1500, optimal: 8000 } let annual = rate(curve, utilization(1000000 - ${principal}, ${principal})) let days = (${due} + 86399999) / 86400000 quote(${principal}, annual, days, 1000, 100, 2000) == Quote { principal: ${expected.principal}, recourse: ${expected.recourse}, lender_due: ${expected.lenderDue}, fee_due: ${expected.feeDue}, rate_bps: ${expected.rate} } }`,
      );
    }
    writeFileSync(
      join(project, "lib/model_parity.ak"),
      "use receivable_v2.{allocate, add_claim, Claim, Capacity}\nuse finance.{settle, Settlement, quote, Quote, Curve, rate, utilization}\nuse aiken/builtin.{serialise_data}\n" +
        cases.join("\n"),
    );
    const result = JSON.parse(
      execFileSync(
        "aiken",
        ["check", "-D", "-m", "model_parity.{..}", project],
        {
          encoding: "utf8",
          timeout: 120_000,
          stdio: ["ignore", "pipe", "pipe"],
        },
      ),
    );
    expect(result.summary.total).toBe(229);
    expect(result.summary.failed).toBe(0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 150_000);
