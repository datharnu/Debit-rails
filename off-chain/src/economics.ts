export type Pricing = {
  paused: boolean;
  buyer: string;
  advanceBps: bigint;
  exposureCap: bigint;
  recourseBps: bigint;
  originationBps: bigint;
  spreadShareBps: bigint;
  base: bigint;
  slope1: bigint;
  slope2: bigint;
  optimal: bigint;
};
export type Quote = {
  principal: bigint;
  recourse: bigint;
  lenderDue: bigint;
  feeDue: bigint;
  rate: bigint;
};
const B = 10_000n;
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);

export function price(
  face: bigint,
  principal: bigint,
  cash: bigint,
  start: number,
  dueAt: number,
  p: Pricing,
  options: { partial?: boolean } = {},
): Quote {
  if (
    p.paused ||
    principal <= 0n ||
    (options.partial
      ? principal > (face * p.advanceBps) / B
      : principal !== (face * p.advanceBps) / B) ||
    principal > cash ||
    principal > p.exposureCap
  )
    throw new Error("Advance exceeds cash, exposure cap or buyer tier.");
  const days = (BigInt(dueAt - start) + 86_399_999n) / 86_400_000n;
  if (days <= 0n || days > 365n)
    throw new Error("Funding term exceeds permitted range.");
  const u = (principal * B) / cash;
  const rate =
    p.base +
    (p.slope1 * min(u, p.optimal)) / p.optimal +
    (p.slope2 * max(0n, u - p.optimal)) / (B - p.optimal);
  const gross = (principal * rate * days) / (365n * B);
  const share = (gross * p.spreadShareBps) / B;
  const recourse = (principal * p.recourseBps + B - 1n) / B;
  const lenderDue = principal + gross - share;
  const feeDue = (principal * p.originationBps) / B + share;
  if (principal <= recourse || lenderDue + feeDue > face)
    throw new Error("Face cannot cover this quote.");
  return { principal, recourse, lenderDue, feeDue, rate };
}

export function settlement(paid: bigint, q: Quote, reserveCash: bigint) {
  const shortage = max(0n, q.lenderDue - paid);
  const recourseLoss = min(q.recourse, shortage);
  const reserveLoss = min(reserveCash, shortage - recourseLoss);
  const lenderLoss = shortage - recourseLoss - reserveLoss;
  const surplus = max(0n, paid - q.lenderDue);
  const fee = min(q.feeDue, surplus);
  return {
    lender: q.lenderDue - lenderLoss,
    supplier: q.recourse - recourseLoss + surplus - fee,
    fee,
    reserve: reserveCash - reserveLoss,
    recourseLoss,
    reserveLoss,
    lenderLoss,
  };
}
