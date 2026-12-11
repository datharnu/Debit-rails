import { config } from "dotenv";

config({ path: "../.env.local", override: false });
config({ path: ".env.local", override: false });

const endpoint = new URL(process.env.DEMETER_PREPROD_URL?.trim() ||
  "https://cardano-preprod.blockfrost-m1.dmtr.host/api/v0");
const key = process.env.DEMETER_API_KEY?.trim();

async function verify() {
  if (!key) throw new Error("DEMETER_API_KEY is required in .env.local.");
  if (endpoint.protocol !== "https:" || endpoint.hostname !== "cardano-preprod.blockfrost-m1.dmtr.host" ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("Use the standard Demeter Preprod Blockfrost endpoint.");
  }
  const url = new URL(endpoint.pathname.replace(/\/$/, "") + "/genesis", endpoint);
  const response = await fetch(url, {
    headers: { "dmtr-api-key": key }, redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Demeter Preprod genesis request returned HTTP ${response.status}.`);
  const genesis = await response.json() as { network_magic?: number };
  if (Number(genesis.network_magic) !== 1) {
    throw new Error("Demeter returned genesis data for an unverified network.");
  }
  console.log("Demeter Blockfrost port verified for Cardano Preprod (network magic 1).");
}
verify().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Demeter Preprod check failed.");
  process.exitCode = 1;
});
