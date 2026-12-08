import { getAccessToken } from "./auth";
import { HttpReallifeApiClient } from "./httpClient";
import { InMemoryMockApiAdapter } from "./mockAdapter";
import type { ReallifeApiClient } from "./types";

let singletonClient: ReallifeApiClient | null = null;

/**
 * Returns the configured /v1 API client.
 * - When NEXT_PUBLIC_API_BASE_URL is set, uses HttpReallifeApiClient with Supabase Bearer token support.
 * - Otherwise falls back to InMemoryMockApiAdapter implementing the exact same /v1 contract.
 */
export function getApiClient(): ReallifeApiClient {
  if (singletonClient) {
    return singletonClient;
  }

  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (baseUrl) {
    singletonClient = new HttpReallifeApiClient({
      baseUrl,
      getAccessToken,
      anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || undefined,
    });
  } else {
    singletonClient = new InMemoryMockApiAdapter();
  }

  return singletonClient;
}

export * from "./auth";
export * from "./constants";
export * from "./errorMessages";
export * from "./idempotency";
export * from "./types";
export { HttpReallifeApiClient, InMemoryMockApiAdapter };
