import { preprodProvider } from "./preprod-provider.mjs";
import { config } from "dotenv";

config({ path: "../.env.local", override: false });
config({ path: ".env.local", override: false });

async function verify() {
  const { name, endpoint, headers } = preprodProvider(process.env);
  if (!headers) throw new Error("Configure DEMETER_API_KEY or BLOCKFROST_PREPROD_PROJECT_ID in .env.local.");
  const url = new URL(endpoint.pathname.replace(/\/$/, "") + "/genesis", endpoint);
  const response = await fetch(url, {
    headers, redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${name} Preprod genesis request returned HTTP ${response.status}.`);
  const genesis = await response.json() as { network_magic?: number };
  console.log(`${name} network_magic=${genesis.network_magic}`);
  if (Number(genesis.network_magic) !== 1) {
    throw new Error("This deployment requires network magic 1.");
  }

}
verify().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Demeter Preprod check failed.");
  process.exitCode = 1;
});
