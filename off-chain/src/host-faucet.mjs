import { BlockfrostProvider, MeshWallet, TxBuilder, deserializeAddress, output } from "@meshsdk/core";
import { createHash } from "node:crypto";
import { preprodProvider } from "./preprod-provider.mjs";

const reserve = `
if redis.call('EXISTS', KEYS[4]) == 1 then return -1 end
for i = 1, 3 do
  if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[i]) then return 0 end
end
for i = 1, 3 do
  if redis.call('INCR', KEYS[i]) == 1 then redis.call('EXPIRE', KEYS[i], 172800) end
end
redis.call('SET', KEYS[4], '1', 'EX', 120)
return 1
`;

const digest = value => createHash("sha256").update(value).digest("hex");
const error = (message, status) => Response.json({ error: message }, { status });

export async function fund(request) {
  const env = process.env;
  if (request.method !== "POST") return error("Use the test wallet funding button.", 405);
  if (env.FAUCET_ENABLED !== "true") return error("Test ADA funding is currently disabled.", 503);
  const ip = request.headers.get("x-vercel-forwarded-for");
  const redis = env.KV_REST_API_URL && env.KV_REST_API_TOKEN
    ? { url: env.KV_REST_API_URL.trim(), token: env.KV_REST_API_TOKEN.trim() }
    : { url: env.UPSTASH_REDIS_REST_URL?.trim(), token: env.UPSTASH_REDIS_REST_TOKEN?.trim() };
  if (!ip || !env.FAUCET_MNEMONIC || !redis.url || !redis.token)
    return error("Test ADA funding is unavailable.", 503);
  let address;
  try {
    ({ address } = await request.json());
    if (typeof address !== "string" || !/^addr_test1[a-z0-9]{40,110}$/.test(address) ||
        !deserializeAddress(address).pubKeyHash) throw new Error();
  } catch {
    return error("Enter a valid Preprod payment address.", 400);
  }
  let step = "network";
  try {
    const { endpoint, headers } = preprodProvider(env);
    const genesis = await fetch(endpoint.href + "/genesis", { headers, redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!headers || !genesis.ok || Number((await genesis.json()).network_magic) !== 1)
      throw new Error("Expected Preprod");
    step = "wallet";
    // The production chain function authenticates to Demeter via headers.
    const production = env.VERCEL_PROJECT_PRODUCTION_URL ?? "invoice-flow-odunayo.vercel.app";
    if (!/^[a-z0-9.-]+$/.test(production)) throw new Error("Invalid production hostname");
    const provider = new BlockfrostProvider("https://" + production + "/chain");
    const words = env.FAUCET_MNEMONIC.trim().split(/\s+/);
    if (![12, 15, 18, 21, 24].includes(words.length) || !words.every(word => /^[a-z]+$/.test(word))) {
      console.error("Faucet mnemonic format validation failed");
      return error("The faucet wallet recovery phrase needs to be corrected by the operator.", 503);
    }
    const wallet = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider,
      key: { type: "mnemonic", words } });
    await wallet.init();
    const day = new Date().toISOString().slice(0, 10);
    const prefix = "invoiceflow:preprod:faucet:";
    step = "rate-limit-store";
    const redisEndpoint = new URL(redis.url);
    if (redisEndpoint.protocol !== "https:" || redisEndpoint.username || redisEndpoint.password)
      return error("The faucet needs an HTTPS Redis REST endpoint.", 503);
    const response = await fetch(redisEndpoint, {
      method: "POST", headers: { authorization: "Bearer " + redis.token, "content-type": "application/json" },
      body: JSON.stringify(["EVAL", reserve, "4", prefix + day + ":address:" + digest(address),
        prefix + day + ":ip:" + digest(ip), prefix + day + ":total", prefix + "lock", "1", "3", "25"]),
      redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.error("Faucet Redis HTTP status", response.status);
      return error("The faucet rate-limit store is unavailable.", 503);
    }
    const { result } = await response.json();
    if (result === -1) return error("The faucet is processing a request. Try again in two minutes.", 429);
    if (result === 0) return error("Today’s faucet limit has been reached. Try again after midnight UTC.", 429);
    if (result !== 1) {
      console.error("Faucet Redis returned no reservation");
      return error("The faucet could not reserve an allowance in Redis.", 503);
    }
    step = "build";
    const tx = await new TxBuilder({ provider, network: "preprod" }).build(
      [output({ address, value: { lovelace: 150_000_000n } })], { payer: wallet },
    );
    step = "sign";
    await tx.sign();
    step = "submit";
    await tx.submit();
    return Response.json({ hash: tx.txHash });
  } catch (err) {
    // Provider exceptions can contain the credentialed URL. Emit only fixed diagnostics.
    const code = err?.code;
    const category = /mnemonic|checksum|entropy/i.test(String(err?.message)) ? "mnemonic-validation" :
      /sodium|wasm|webassembly/i.test(String(err?.message)) ? "crypto-runtime" : "unclassified";
    console.error("Faucet failed at", step, category,
      typeof code === "string" && /^[A-Z_0-9]{3,42}$/.test(code) ? code : "error");
    return error("Test ADA funding could not be confirmed. Check the wallet balance before retrying.", 503);
  }
}
