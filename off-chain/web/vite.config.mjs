import { defineConfig, loadEnv, searchForWorkspaceRoot } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const config = { ...loadEnv(mode, repository, ""), ...process.env };
  const apiKey = config.DEMETER_API_KEY?.trim();
  const endpoint = new URL(config.DEMETER_PREPROD_URL?.trim() ||
    "https://cardano-preprod.blockfrost-m1.dmtr.host/api/v0");
  if (endpoint.protocol !== "https:" || endpoint.hostname !== "cardano-preprod.blockfrost-m1.dmtr.host" ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("DEMETER_PREPROD_URL must be the standard Demeter Preprod Blockfrost endpoint.");
  }
  return {
    plugins: [nodePolyfills({ include: ['buffer','crypto','events','stream','process','util','vm'], globals: { Buffer: true, global: true, process: true } })],
    build: { target: 'esnext' },
    server: {
      port: 4173,
      fs: { allow: [searchForWorkspaceRoot(repository), repository] },
      proxy: apiKey ? {
        "/chain": {
          target: endpoint.origin,
          headers: { "dmtr-api-key": apiKey },
          changeOrigin: true,
          rewrite: (path) => endpoint.pathname.replace(/\/$/, "") + path.slice(6),
        },
      } : undefined,
      middlewareMode: false,
    },
    define: {
      __CHAIN_CONFIGURED__: JSON.stringify(Boolean(apiKey)),
      __PUBLIC_POOL__: JSON.stringify(config.INVOICEFLOW_PREPROD_POOL ?? ""),
      __TREASURY__: JSON.stringify(config.INVOICEFLOW_PREPROD_TREASURY_ADDRESS ?? ""),
      __PUBLIC_DEPLOYMENT__: JSON.stringify(config.INVOICEFLOW_PREPROD_DEPLOYMENT ?? ""),
    },
  };
});
