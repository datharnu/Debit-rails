import { describe, expect, it } from "vitest";
import { price } from "./economics.js";

const pricing = {
  buyer: "11".repeat(28),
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

describe("partial pool pricing", () => {
  it("preserves the full-advance requirement for existing callers", () => {
    expect(() =>
      price(1000000n, 500000n, 1000000n, 0, 100000, pricing),
    ).toThrow();
    expect(price(1000000n, 800000n, 1000000n, 0, 100000, pricing)).toEqual(
      price(1000000n, 800000n, 1000000n, 0, 100000, pricing, { partial: true }),
    );
  });
  it("quotes a partial allocation using actual pool utilization", () => {
    expect(
      price(1000000n, 500000n, 1000000n, 0, 100000, pricing, { partial: true }),
    ).toEqual({
      principal: 500000n,
      recourse: 50000n,
      lenderDue: 500063n,
      feeDue: 5015n,
      rate: 575n,
    });
  });
  it("enforces advance and exposure ceilings in partial mode", () => {
    expect(() =>
      price(1000000n, 800001n, 1000000n, 0, 100000, pricing, { partial: true }),
    ).toThrow();
    expect(() =>
      price(
        1000000n,
        500000n,
        1000000n,
        0,
        100000,
        { ...pricing, exposureCap: 499999n },
        { partial: true },
      ),
    ).toThrow();
  });
});
