export function preprodProvider(env: Record<string, string | undefined>): {
  name: string;
  endpoint: URL;
  headers?: Record<string, string>;
};
