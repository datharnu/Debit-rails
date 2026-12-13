import { describe, expect, it } from "vitest";
import {
  addClaim,
  allocatePayment,
  settleReceivable,
} from "./receivable-v2.js";

const first = {
  id: "a",
  lender: "pool-a",
  principal: 500n,
  lenderDue: 510n,
  feeDue: 5n,
  recourse: 50n,
};
const second = {
  id: "b",
  lender: "pool-b",
  principal: 300n,
  lenderDue: 306n,
  feeDue: 3n,
  recourse: 30n,
};
const empty = { face: 1000n, limit: 800n, claims: [] };
const funded = addClaim(addClaim(empty, first), second);

describe("v2 receivable reference model", () => {
  it("rejects financing above shared capacity and duplicate claim identity", () => {
    expect(() =>
      addClaim(funded, { ...second, id: "c", principal: 1n }),
    ).toThrow();
    expect(() => addClaim(addClaim(empty, first), first)).toThrow();
    expect(
      funded.claims.reduce((sum, claim) => sum + claim.principal, 0n),
    ).toBe(800n);
  });
  it("allocates short payment and losses across both lenders", () => {
    const out = settleReceivable(funded, 600n, 40n);
    expect(out.claims.map((claim) => [claim.paid, claim.loss])).toEqual([
      [450n, 60n],
      [270n, 36n],
    ]);
    expect([out.recourseLoss, out.reserveLoss, out.fee, out.supplier]).toEqual([
      80n,
      40n,
      0n,
      0n,
    ]);
  });
  it("conserves every unit through full, partial and default outcomes", () => {
    for (let paid = 0n; paid <= 1000n; paid++) {
      const out = settleReceivable(funded, paid, 40n);
      expect(out.lender + out.fee + out.supplier + out.reserve).toBe(
        paid + 120n,
      );
      expect(out.claims.reduce((sum, claim) => sum + claim.paid, 0n)).toBe(
        out.lender,
      );
      expect(out.claims.reduce((sum, claim) => sum + claim.loss, 0n)).toBe(
        out.lenderLoss,
      );
    }
  });
  it("assigns rounding dust deterministically", () => {
    expect(
      allocatePayment([first, second], 1n).map((claim) => claim.paid),
    ).toEqual([0n, 1n]);
  });
  it("conserves cash and bounds proportional error across generated portfolios", () => {
    let seed = 4127n;
    const next = () => {
      seed = (seed * 48271n) % 2147483647n;
      return seed;
    };
    for (let count = 1; count <= 32; count++) {
      for (let sample = 0; sample < 100; sample++) {
        const claims = Array.from({ length: count }, (_, index) => ({
          ...first,
          id: String(index),
          lenderDue: next() * next() + 1n,
        }));
        const total = claims.reduce((sum, claim) => sum + claim.lenderDue, 0n);
        const cash =
          sample === 0 ? 0n : sample === 1 ? total : next() % (total + 1n);
        const payouts = allocatePayment(claims, cash);
        expect(payouts.reduce((sum, claim) => sum + claim.paid, 0n)).toBe(cash);
        payouts.forEach((payout, index) => {
          const error = payout.paid * total - cash * claims[index].lenderDue;
          expect(error > -total && error < total).toBe(true);
          expect(payout.paid >= 0n && payout.loss >= 0n).toBe(true);
        });
      }
    }
  });
});
