/** Server-side configuration shared by the CLI and the Vite proxy. */
export function preprodProvider(env: Record<string, string | undefined>) {
  const project = env.BLOCKFROST_PREPROD_PROJECT_ID?.trim();
  if (project) {
    if (!project.startsWith("preprod")) throw new Error("Select a Cardano Preprod Blockfrost project.");
    return {
      name: "Blockfrost", endpoint: new URL("https://cardano-preprod.blockfrost.io/api/v0"),
      headers: { project_id: project } as Record<string, string>,
    };
  }
  const endpoint = new URL(env.DEMETER_PREPROD_URL?.trim() ||
    "https://cardano-preprod.blockfrost-m1.dmtr.host/api/v0");
  if (endpoint.href.replace(/\/$/, "") !== "https://cardano-preprod.blockfrost-m1.dmtr.host/api/v0")
    throw new Error("Use the standard HTTPS Demeter Preprod Blockfrost endpoint.");
  const key = env.DEMETER_API_KEY?.trim();
  return { name: "Demeter", endpoint, headers: key ? { "dmtr-api-key": key } as Record<string, string> : undefined };
}
