import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const path = process.argv[2] ?? "evidence/business-replay.json";
const decoded = readFileSync(path, "utf8").trim();
const receipts = path.endsWith(".jsonl") ? decoded.split(/\r?\n/).map(JSON.parse) : [JSON.parse(decoded)];
const receipt = receipts.find(row => row.scenario === "full");
assert.ok(receipt, "Full-repayment replay row required");
assert.deepEqual(receipt.actual, receipt.expected);

const face = BigInt(receipt.terms.face);
const principal = BigInt(receipt.terms.advance);
const poolBeforeDraw = 1_000_000n;
const lenderCredit = BigInt(receipt.actual.lender);
const supplierCredit = BigInt(receipt.actual.supplier);
const protocolRevenue = BigInt(receipt.actual.fee);
const reserveRemaining = BigInt(receipt.actual.reserve);
const annualBps = 800n;
const days = 1n;
const recourseBps = 1000n;
const originationBps = 100n;
const spreadShareBps = 2000n;
const basis = 10000n;
const gross = principal * annualBps * days / (365n * basis);
const protocolSpread = gross * spreadShareBps / basis;
const origination = principal * originationBps / basis;
const holdback = (principal * recourseBps + basis - 1n) / basis;
assert.equal(lenderCredit, principal + gross - protocolSpread);
assert.equal(protocolRevenue, origination + protocolSpread);
assert.equal(supplierCredit, face + holdback - lenderCredit - protocolRevenue);
assert.equal(reserveRemaining, 20_000n);
console.log(JSON.stringify({
  network: receipt.network, close: receipt.close, face, principal, poolBeforeDraw,
  utilizationBps: principal * basis / poolBeforeDraw, annualBps, days, holdback,
  supplierAtFunding: principal - holdback, gross, origination, protocolSpread,
  protocolRevenue, lenderIncome: lenderCredit - principal,
  supplierAtClose: supplierCredit, reserveRemaining,
  breakEvenCostAndLoss: protocolRevenue,
}, (_, value) => typeof value === "bigint" ? String(value) : value, 2));
