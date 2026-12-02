import { HttpReallifeApiClient } from "./httpClient";
import { InMemoryMockApiAdapter } from "./mockAdapter";
import type { ReallifeApiClient } from "./types";

let singletonClient: ReallifeApiClient | null = null;

/**
 * Returns the configured /v1 API client.
 * - When NEXT_PUBLIC_API_BASE_URL is set, uses HttpReallifeApiClient against the real backend.
 * - Otherwise falls back to InMemoryMockApiAdapter implementing the exact same /v1 contract.
 */
export function getApiClient(): ReallifeApiClient {
  if (singletonClient) {
    return singletonClient;
  }

  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (baseUrl) {
    singletonClient = new HttpReallifeApiClient({ baseUrl });
  } else {
    singletonClient = new InMemoryMockApiAdapter();
  }

  return singletonClient;
}

export * from "./constants";
export * from "./idempotency";
export * from "./types";
export { HttpReallifeApiClient, InMemoryMockApiAdapter };
