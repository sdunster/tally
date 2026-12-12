export function getGraphQLEndpoint() {
  if (import.meta.env.MODE === "development") {
    return "http://localhost:8000/";
  }
  if (import.meta.env.PROD && !import.meta.env.VITE_API_URL) {
    throw new Error("VITE_API_URL must be set for a production build");
  }
  return import.meta.env.VITE_API_URL ?? "http://localhost:8000/";
}

/** Media and upload URLs from the API may be relative to its origin; this isn't. */
export function resolveApiUrl(url: string): string {
  const api = new URL(getGraphQLEndpoint(), window.location.href);
  return new URL(url, api).href;
}
