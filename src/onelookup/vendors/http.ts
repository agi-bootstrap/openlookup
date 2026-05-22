/**
 * Shared vendor HTTP helper. Returns parsed JSON on a 2xx response, or null on
 * ANY failure — non-2xx, timeout, network error, or malformed JSON. Vendor
 * clients must never throw: a null degrades the endpoint to honest null-shaped
 * output, whereas a throw would surface as a 500 for the whole request.
 */
export async function vendorFetchJson(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}
