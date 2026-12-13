#!/usr/bin/env python3
"""Check five selected security mutants in isolated copies; never edit deployable sources."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "on-chain"
SEED = 783039210
MUTANTS = [
    ("invoice-capacity", "lib/receivable_v2.ak", "remaining(state.limit, list.map(claims, fn(item) { item.principal }))", "remaining(state.face, list.map(claims, fn(item) { item.principal }))", "receivable_market", "reject_draw_over_shared_limit"),
    ("supplier-consent", "validators/receivable_market.ak", "expect list.has(tx.extra_signatories, terms.supplier)", "expect bytearray.length(terms.supplier) == 28", "receivable_market", "reject_unsigned_supplier"),
    ("pool-quote", "validators/receivable_pool.ak", "claim.lender_due == quote.lender_due", "claim.lender_due >= quote.lender_due", "receivable_pool", "reject_fabricated_quote"),
    ("allocation-conservation", "lib/receivable_v2.ak", "let target = cash * next / total", "let target = cash * due / total", "receivable_v2", "allocation_conserves_cash"),
    ("settings-snapshot-continuation", "validators/receivable_snapshot_pool.ak", "actual == state", "actual.available == state.available", "receivable_snapshot_pool", "reject_forged_parameter_snapshot"),
    ("expiry-maturity", "validators/receivable_recovery.ak", "expect interval.is_entirely_after(tx.validity_range, terms.due)", "expect terms.due > 0", "receivable_recovery", "reject_expiry_before_maturity"),
]

def project(destination):
    destination.mkdir()
    for name in ["aiken.toml", "aiken.lock"]:
        if (SOURCE / name).exists():
            shutil.copy2(SOURCE / name, destination / name)
    for name in ["lib", "validators", "build"]:
        if (SOURCE / name).exists():
            shutil.copytree(SOURCE / name, destination / name)

def check(directory, match=None):
    args = ["aiken", "check", "-D", "--seed", str(SEED), "--max-success", "500"]
    if match:
        args += ["-m", match, "-e"]
    result = subprocess.run(args + [str(directory)], text=True, capture_output=True, timeout=180)
    try:
        data = json.loads(result.stdout)
    except json.JSONDecodeError:
        raise RuntimeError("Mutation check did not produce test results; compile errors do not count as killed mutants.\n" + result.stderr[-1500:])
    return result.returncode, data

def main():
    report = {"scope": "Six selected source mutants; not exhaustive mutation coverage, an audit, or node-submitted attack transactions.", "seed": SEED, "max_success": 500, "mutants": []}
    hashes = {name: hashlib.sha256((SOURCE / name).read_bytes()).hexdigest() for _, name, *_ in MUTANTS}
    with tempfile.TemporaryDirectory(prefix="invoiceflow-mutations-") as temporary:
        baseline = Path(temporary) / "baseline"
        project(baseline)
        code, data = check(baseline)
        if code != 0 or data["summary"]["failed"]:
            raise RuntimeError("The unmodified baseline must pass before testing mutants.")
        report["baseline"] = data["summary"]
        for name, file, before, after, module, test in MUTANTS:
            isolated = Path(temporary) / name
            shutil.copytree(baseline, isolated)
            target = isolated / file
            text = target.read_text()
            if text.count(before) != 1:
                raise RuntimeError("Mutation anchor changed: " + name)
            target.write_text(text.replace(before, after, 1))
            code, data = check(isolated, module + ".{" + test + "}")
            failures = [item["title"] for group in data["modules"] for item in group["tests"] if item["status"] == "fail"]
            killed = code != 0 and data["summary"]["total"] == 1 and failures == [test]
            report["mutants"].append({"name": name, "file": file, "test": module + "." + test, "killed": killed, "source_sha256": hashes[file]})
            if not killed:
                raise RuntimeError("Expected the selected test to kill mutant: " + name)
    if any(hashlib.sha256((SOURCE / file).read_bytes()).hexdigest() != value for file, value in hashes.items()):
        raise RuntimeError("Deployable sources changed during mutation checking.")
    report["deployable_sources_unchanged"] = True
    print(json.dumps(report, indent=2))

if __name__ == "__main__":
    main()
