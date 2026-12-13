import assert from "node:assert/strict";
import { test } from "node:test";
import handler from "./chain.mjs";

const hash = "a".repeat(64);
function request(path, method = "GET") {
  return new Request("https://invoiceflow.test/api/chain?path=" + encodeURIComponent(path), { method });
}
test("forwards only the read-only redeemer path after confirming Preprod", async () => {
  const originalFetch = globalThis.fetch;
  const previous = process.env.BLOCKFROST_PREPROD_PROJECT_ID;
  process.env.BLOCKFROST_PREPROD_PROJECT_ID = "preprod-test-fixture";
  const paths = [];
  globalThis.fetch = async url => {
    const path = new URL(url).pathname;
    paths.push(path);
    return path.endsWith("/genesis") ? Response.json({ network_magic: 1 }) : Response.json([{ unit_mem: "10", unit_steps: "20" }]);
  };
  try {
    const response = await handler.fetch(request("txs/" + hash + "/redeemers"));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [{ unit_mem: "10", unit_steps: "20" }]);
    assert.deepEqual(paths, ["/api/v0/genesis", "/api/v0/txs/" + hash + "/redeemers"]);
    for (const [path, method] of [["txs/invalid/redeemers", "GET"], ["txs/" + hash + "/redeemers/private", "GET"], ["txs/" + hash + "/redeemers", "POST"]]) {
      assert.equal((await handler.fetch(request(path, method))).status, 404);
    }
    assert.equal(paths.length, 2, "Rejected paths must not reach the upstream provider.");
    globalThis.fetch = async () => Response.json({ network_magic: 2 });
    assert.equal((await handler.fetch(request("txs/" + hash + "/redeemers"))).status, 503);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous === undefined) delete process.env.BLOCKFROST_PREPROD_PROJECT_ID;
    else process.env.BLOCKFROST_PREPROD_PROJECT_ID = previous;
  }
});
