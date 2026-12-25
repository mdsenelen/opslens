import { pingResponseSchema, type PingResponse } from "@opslens/shared-types";
import type { z } from "zod";

// This module runs on both sides. On the server, OPSLENS_API_URL may point
// somewhere only the server can reach. In the browser that variable does
// not exist (Next.js only inlines NEXT_PUBLIC_* into client bundles), so
// client-side fetches must use the public URL, the same one
// realtime-client.ts's EventSource uses.
const API_BASE_URL = process.env.OPSLENS_API_URL ?? process.env.NEXT_PUBLIC_OPSLENS_API_URL ?? "http://localhost:4000";

export type ApiError =
  | { kind: "network"; message: string }
  | { kind: "validation"; message: string }
  | { kind: "not-found"; message: string }
  | { kind: "server"; message: string; status: number };

export function isApiError(result: unknown): result is ApiError {
  return typeof result === "object" && result !== null && "kind" in result;
}

/**
 * Fetch options for the landing page: answer at once with the last good
 * response and fetch a newer one in the background. The free host puts the
 * API to sleep, and waiting for it to wake held the first page for 44
 * seconds. Next.js only stores successful responses, so an outage never
 * replaces good data. The page asks for live data as soon as the API
 * answers the browser (fleet-overview.tsx).
 *
 * On for the hosted demo only: locally and in tests, a saved response from
 * before the last reseed would point at rows that no longer exist.
 */
export function savedCopy(): RequestInit {
  return process.env.VERCEL || process.env.OPSLENS_SAVED_COPY ? { cache: "force-cache", next: { revalidate: 60 } } : {};
}

/**
 * The API-client boundary: every module-specific fetcher (services-client,
 * metrics-client, alerts-client, deployments-client) calls through this
 * instead of `fetch` directly, so every failure mode — network failure,
 * 404, other non-2xx, or a response that fails the same Zod schema the API
 * itself validates its output against — is normalized into the ApiError
 * union in exactly one place.
 */
export async function fetchApi<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T | ApiError> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { cache: "no-store", ...init });
  } catch (err) {
    return { kind: "network", message: (err as Error).message };
  }

  if (response.status === 404) {
    return { kind: "not-found", message: `${path} not found` };
  }
  if (!response.ok) {
    return {
      kind: "server",
      status: response.status,
      message: `api responded with ${response.status}`,
    };
  }

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    // A copy saved before the last deploy may have an older shape.
    if (init?.cache === "force-cache") return fetchApi(path, schema);
    return { kind: "validation", message: parsed.error.message };
  }
  return parsed.data;
}

/** Builds a `?a=1&b=2` query string, dropping undefined values. */
export function toQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function getPing(): Promise<PingResponse | ApiError> {
  return fetchApi("/api/ping", pingResponseSchema);
}

/** User-facing copy for each ApiError kind, per docs/spec/02-user-journeys.md's state table. */
export function describeApiError(error: ApiError): string {
  switch (error.kind) {
    case "network":
      return `Can't reach the API — ${error.message}.`;
    case "not-found":
      return "Not found.";
    case "validation":
      return "Something went wrong loading this.";
    case "server":
      return `The API returned an error (status ${error.status}).`;
  }
}
