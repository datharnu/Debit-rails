import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { scenarioCases } from "./cases.js";
import { runCore, type ReplayDeployment } from "./core-replay.js";
import { authorityScript } from "./liquidity.js";
import { config } from "dotenv";
import {
  BlockfrostProvider,
  MeshWallet,
  resolvePaymentKeyHash,
  resolveScriptHash,
  serializeRewardAddress,
} from "@meshsdk/core";

config({ path: "../.env.local", override: false });
config({ path: ".env.local", override: false });

const proxy = "http://127.0.0.1:4173/chain";
const provider = new BlockfrostProvider(proxy);

function required(label: string): string {
  const value = process.env[label]?.trim();
  if (!value) throw new Error(`Missing ${label}.`);
  return value;
}

async function testWallet(environmentVariable: string) {
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: {
      type: "mnemonic",
      words: required(environmentVariable).split(/\s+/),
    },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  return { wallet, address, key: resolvePaymentKeyHash(address) };
}

async function replay() {
  // The loopback proxy owns the Demeter credentials. Verify genesis before any
  // transaction can be signed or sent, independent of what the UI says.
  const response = await fetch(proxy + "/genesis", {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok)
    throw new Error(`Network check failed with HTTP ${response.status}.`);
  const genesis = (await response.json()) as { network_magic?: number };
  const magic = Number(genesis.network_magic);
  if (magic !== 1) throw new Error(`Expected Preprod (1), received network magic ${magic}.`);
  console.log("Cardano Preprod network_magic=" + magic);
  const selected = process.env.PREPROD_SCENARIOS?.split(",") ?? scenarioCases.map(scenario => scenario.name);
  if (!selected.length || new Set(selected).size !== selected.length ||
      !selected.every(name => scenarioCases.some(scenario => scenario.name === name)))
    throw new Error("Invalid PREPROD_SCENARIOS.");
  const existing: ReplayDeployment | undefined = process.env.PREPROD_REUSE_DEPLOYMENT
    ? JSON.parse(await readFile(resolve("..", process.env.PREPROD_REUSE_DEPLOYMENT), "utf8"))
    : undefined;
  const resumePoolTx = process.env.PREPROD_RESUME_POOL_TX;
  if (resumePoolTx && (!existing || selected.length !== 1 || !/^[a-f0-9]{64}$/.test(resumePoolTx)))
    throw new Error("Pool resume requires an existing deployment, one scenario and a valid transaction hash.");
  const buyer = await testWallet("INVOICEFLOW_BUYER_MNEMONIC");
  const financier = await testWallet("INVOICEFLOW_FINANCIER_MNEMONIC");
  const supplier = await testWallet("INVOICEFLOW_SUPPLIER_MNEMONIC");
  const reward = serializeRewardAddress(
    resolveScriptHash(authorityScript(buyer.key).code, "V3"),
    true,
    0,
  );
  // A registered, undelegated script can be reported as inactive.
  const history = await fetch(proxy + "/accounts/" + reward + "/registrations?order=desc&count=1");
  if (!history.ok && history.status !== 404)
    throw new Error("Cannot verify arbiter registration history.");
  const certificates = history.ok ? await history.json() : [];
  if (!Array.isArray(certificates) || (certificates.length &&
      !["registered", "deregistered"].includes(certificates[0].action)))
    throw new Error("Unrecognized arbiter registration history.");
  const registered = certificates[0]?.action === "registered";
  const ledger = await mkdtemp(resolve("../preprod-run-"));
  console.log("Public transaction receipts directory", ledger);
  const evidence = process.env.PREPROD_EVIDENCE ? resolve("..", process.env.PREPROD_EVIDENCE) : undefined;
  if (evidence) await mkdir(dirname(evidence), { recursive: true });
  await runCore(
    provider,
    "preprod",
    { buyer, supplier, lender: financier },
    true,
    (row) => {
      const line = JSON.stringify(row, (_, v) =>
        typeof v === "bigint" ? v.toString() : v,
      );
      appendFileSync(resolve(ledger, "receipts.jsonl"), line + "\n");
      if (evidence && "scenario" in row) {
        appendFileSync(evidence, line + "\n");
        execFileSync("just", ["verify-receipts", evidence, String(row.scenario)], {
          cwd: resolve(".."),
          env: { ...process.env, PREPROD_RECEIPTS_API: proxy },
          stdio: "inherit",
        });
      }
      console.log(line);
    },
    registered,
    scenarioCases.filter(scenario => selected.includes(scenario.name)).map(scenario => scenario.name),
    existing,
    resumePoolTx,
  );
}
replay().catch((error: unknown) => {
  // Provider errors can embed request headers and signed CBOR. Only expose
  // recognized diagnostic labels, never the raw response.
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    messages.push(String(current));
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z_0-9]{3,48}$/.test(code)) console.error("Provider or builder code", code);
    current = current instanceof Error ? current.cause : undefined;
  }
  const detail = messages.join(" ");
  const labels = detail.match(/No authenticated pool matches the resume transaction|Only an untouched initialized pool can resume|Pool resume requires an existing deployment|Need a separate test ADA seed UTxO above 6 ADA|Cannot verify arbiter registration history|Invalid PREPROD_SCENARIOS|Unknown input|BadInputsUTxO|AssertionError|address index did not catch up|liquidity vault has not been initialized|BadInputsUTxO|ValueNotConservedUTxO|InsufficientCollateral|OutsideValidityIntervalUTxO|FeeTooSmallUTxO|NoCollateralInputs|not enough|insufficient|collateral|UTxO Balance Insufficient|already registered|StakeKeyRegisteredDELEG|failed to fetch|ECONNREFUSED|timeout|request failed with status code [0-9]{3}|evaluate|ScriptWitnessNotValidatingUTXOW|ExUnitsTooBigUTxO|missing input|selection|account|cost model|invalid transaction|ValidationTagMismatch|DeserialisationFailure|MissingVKeyWitnessesUTXOW|No UTxOs found|Expected Preprod/gi);
  console.error("Preprod replay stopped.", [...new Set(labels ?? [])].join(", ") || "Unclassified transaction or provider failure.");
  process.exitCode = 1;
});
