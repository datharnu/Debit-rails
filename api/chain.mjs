import { preprodProvider } from "../off-chain/src/preprod-provider.mjs";

const hash = "[a-f0-9]{64}";
const readPath = new RegExp(
  "^(genesis|blocks/latest|epochs/latest/parameters|txs/" + hash +
  "(/(utxos|redeemers))?|addresses/addr_test1[a-z0-9]+/utxos(/[a-f0-9]{56,120})?)$",
);
const writePaths = new Set(["utils/txs/evaluate/utxos", "tx/submit"]);

export default {
  async fetch(request) {
    try {
      const source = new URL(request.url);
      const path = source.searchParams.get("path") ?? source.pathname.slice("/chain/".length);
      const read = request.method === "GET" && readPath.test(path);
      if (!read && !(request.method === "POST" && writePaths.has(path)))
        return Response.json({ error: "Unsupported chain request." }, { status: 404 });
      const { endpoint, headers } = preprodProvider(process.env);
      if (!headers) throw new Error("Missing provider");
      const genesis = await fetch(endpoint.href + "/genesis", { headers, redirect: "error", signal: AbortSignal.timeout(8000) });
      if (!genesis.ok || Number((await genesis.json()).network_magic) !== 1)
        throw new Error("Wrong network");
      if (path === "genesis") return Response.json({ network_magic: 1 });
      const target = new URL(endpoint.href.replace(/\/$/, "") + "/" + path);
      for (const key of ["page", "count", "order"]) {
        const value = source.searchParams.get(key);
        if (value !== null) target.searchParams.set(key, value);
      }
      if (!read) headers["content-type"] = path === "tx/submit" ? "application/cbor" : "application/json";
      const body = read ? undefined : await request.arrayBuffer();
      if (body && body.byteLength > 128_000)
        return Response.json({ error: "Chain request is too large." }, { status: 413 });
      const upstream = await fetch(target, { method: request.method, headers, body, redirect: "error", signal: AbortSignal.timeout(15000) });
      return new Response(upstream.body, { status: upstream.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    } catch {
      return Response.json({ error: "Cardano Preprod is temporarily unavailable." }, { status: 503 });
    }
  },
};
