import { LruCache } from "./lru-cache";

/**
 * Result cache.
 *
 * Mirrors OpenLookup's "7-day cache" with a `bypass_cache: true` body flag to
 * force a fresh lookup. Each endpoint gets its own LRU; cache key is the
 * canonicalized input string.
 *
 * The cached value is the full envelope `data` block PLUS a `cached_at`
 * timestamp; we update `cache_hit=true` and `credits_used=0` at read time so
 * the stored payload doesn't go stale on subsequent reads.
 */

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES_PER_ENDPOINT = 10_000;

// Use Object.create(null) to prevent prototype property names ("constructor",
// "toString", "__proto__", etc.) from masquerading as pre-existing cache
// buckets. A plain `{}` would make `caches["constructor"]` return
// Object.prototype.constructor (a Function) instead of undefined, causing
// bucketFor() to return a non-LruCache and crash on `.get()`.
const caches: Record<string, LruCache<string, CachedEntry>> = Object.create(null);

export interface CachedEntry {
  /** ISO timestamp of when we stored this. */
  cachedAt: string;
  /** Original processing time so we can report what the live call cost. */
  originalProcessingMs: number;
  /** The envelope's data.insights block. */
  insights: Record<string, unknown>;
  /** The envelope's data.classification block. */
  classification: Record<string, unknown>;
  /** The envelope's data.recommendations block. */
  recommendations: import("./envelope").Recommendations;
  /** The envelope's data.risk_assessment block. */
  risk_assessment: import("./envelope").RiskAssessment;
  /** data_sources from the original call. */
  data_sources: string[];
  /** Endpoint-specific extra metadata keys (e.g. email's fallback_used). */
  metadata_extra?: Record<string, unknown>;
}

function bucketFor(endpoint: string): LruCache<string, CachedEntry> {
  if (!caches[endpoint]) {
    caches[endpoint] = new LruCache<string, CachedEntry>({
      max: MAX_ENTRIES_PER_ENDPOINT,
      ttlMs: SEVEN_DAYS_MS,
    });
  }
  return caches[endpoint];
}

export function cacheKeyFor(endpoint: string, normalizedInput: string): string {
  // Endpoint is encoded in the bucket; key need only be the input.
  return normalizedInput.toLowerCase().trim();
}

export function getCached(endpoint: string, normalizedInput: string): CachedEntry | undefined {
  return bucketFor(endpoint).get(cacheKeyFor(endpoint, normalizedInput));
}

export function setCached(
  endpoint: string,
  normalizedInput: string,
  entry: CachedEntry,
): void {
  bucketFor(endpoint).set(cacheKeyFor(endpoint, normalizedInput), entry);
}

/**
 * Test/operator helper: wipe one bucket or all.
 */
export function clearResultCache(endpoint?: string): void {
  if (endpoint) {
    caches[endpoint]?.clear();
  } else {
    for (const k of Object.keys(caches)) caches[k]?.clear();
  }
}
