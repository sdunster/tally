const CLIENT_VERSION_HEADER = "X-Client-Version";

export function clientHeaders(): Record<string, string> {
  return {
    [CLIENT_VERSION_HEADER]: import.meta.env.VITE_CLIENT_VERSION ?? "dev",
  };
}
