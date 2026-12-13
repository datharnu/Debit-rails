import { preprodProvider } from "../src/preprod-provider.mjs";
import { defineConfig, loadEnv, searchForWorkspaceRoot } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const config = { ...loadEnv(mode, repository, ""), ...process.env };
  const { endpoint, headers } = preprodProvider(config);
  return {
    plugins: [nodePolyfills({ include: ['assert','buffer','crypto','events','stream','process','util','vm'], globals: { Buffer: true, global: true, process: true } })],
    build: {
      target: 'esnext',
      // Preserve CommonJS initialization order in Mesh's CBOR dependency cycle.
      commonjsOptions: { strictRequires: true },
    },
    server: {
      port: 4173,
      fs: { allow: [searchForWorkspaceRoot(repository), repository] },
      proxy: headers ? {
        "/chain": {
          target: endpoint.origin,
          headers,
          changeOrigin: true,
          rewrite: (path) => endpoint.pathname.replace(/\/$/, "") + path.slice(6),
        },
      } : undefined,
      middlewareMode: false,
    },
    define: {
      __CHAIN_CONFIGURED__: JSON.stringify(Boolean(headers)),
      __PUBLIC_POOL__: JSON.stringify(config.INVOICEFLOW_PREPROD_POOL ?? ""),
      __TREASURY__: JSON.stringify(config.INVOICEFLOW_PREPROD_TREASURY_ADDRESS ?? ""),
      __PUBLIC_DEPLOYMENT__: JSON.stringify(config.INVOICEFLOW_PREPROD_DEPLOYMENT ?? ""),
    },
  };
});
