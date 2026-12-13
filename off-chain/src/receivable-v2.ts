import { settlement } from "./economics.js";

export type FinancingClaim = {
  id: string;
  lender: string;
  principal: bigint;
  lenderDue: bigint;
  feeDue: bigint;
  recourse: bigint;
};

export type ReceivableCapacity = {
  face: bigint;
  limit: bigint;
  claims: FinancingClaim[];
};

export function addClaim(
  state: ReceivableCapacity,
  claim: FinancingClaim,
): ReceivableCapacity {
  const claims = [...state.claims, claim];
  if (
    state.face <= 0n ||
    state.limit <= 0n ||
    state.limit > state.face ||
    claims.length > 32 ||
    new Set(claims.map((item) => item.id)).size !== claims.length ||
    claims.some(
      (item) =>
        !item.id ||
        !item.lender ||
        item.principal <= 0n ||
        item.lenderDue < item.principal ||
        item.feeDue < 0n ||
        item.recourse < 0n ||
        item.recourse >= item.principal,
    ) ||
    claims.reduce((sum, item) => sum + item.principal, 0n) > state.limit ||
    claims.reduce((sum, item) => sum + item.lenderDue + item.feeDue, 0n) >
      state.face
  ) {
    throw new Error("Invalid receivable financing claim.");
  }
  return { ...state, claims };
}

/** Cumulative proportional allocation gives every raw unit a deterministic owner. */
export function allocatePayment(claims: FinancingClaim[], amount: bigint) {
  if (
    claims.length === 0 ||
    claims.length > 32 ||
    claims.some((claim) => claim.lenderDue <= 0n)
  ) {
    throw new Error("Invalid lender claims.");
  }
  const total = claims.reduce((sum, claim) => sum + claim.lenderDue, 0n);
  if (total <= 0n || amount < 0n || amount > total)
    throw new Error("Invalid lender payment.");
  let cumulative = 0n;
  let allocated = 0n;
  return claims.map((claim) => {
    cumulative += claim.lenderDue;
    const target = (amount * cumulative) / total;
    const paid = target - allocated;
    allocated = target;
    return {
      id: claim.id,
      lender: claim.lender,
      paid,
      loss: claim.lenderDue - paid,
    };
  });
}

export function settleReceivable(
  state: ReceivableCapacity,
  paid: bigint,
  reserve: bigint,
) {
  if (paid < 0n || paid > state.face || reserve < 0n)
    throw new Error("Invalid settlement cash.");
  const validated = state.claims.reduce(addClaim, { ...state, claims: [] });
  const quote = validated.claims.reduce(
    (sum, claim) => ({
      principal: sum.principal + claim.principal,
      lenderDue: sum.lenderDue + claim.lenderDue,
      feeDue: sum.feeDue + claim.feeDue,
      recourse: sum.recourse + claim.recourse,
      rate: 0n,
    }),
    { principal: 0n, lenderDue: 0n, feeDue: 0n, recourse: 0n, rate: 0n },
  );
  const result = settlement(paid, quote, reserve);
  return {
    ...result,
    claims: allocatePayment(validated.claims, result.lender),
  };
}
