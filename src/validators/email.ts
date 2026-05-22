import { isDisposableDomain } from "../lib/disposable-domains";
import { resolveMx } from "node:dns/promises";
import type { EmailResponse } from "../schemas/email";
import { LruCache } from "../lib/lru-cache";

// Re-export the underlying disposable-domain check so consumers can import it
// from this module (matches the validator-co-locates-its-helpers pattern).
// The previous one-line `isDisposable` wrapper added a layer of indirection
// without any per-validator logic — drop it in favor of the direct re-export.
export { isDisposableDomain };

export type SyntaxResult =
  | { valid: true }
  | { valid: false; reason: "empty" | "missing_at" | "empty_local" | "empty_domain" | "no_tld" };

export interface MxResult {
  found: boolean;
  records: { exchange: string; priority: number }[];
}

// Reject control chars: 0x00-0x1F and 0x7F (DEL). This also catches \r, \n, \t, null byte.
const CONTROL_CHAR_RE = /[\x00-\x1F\x7F]/;

export function checkSyntax(input: string): SyntaxResult {
  // Unicode-normalize (NFKC) so compatibility forms like fullwidth @ map to ASCII @,
  // then trim leading/trailing whitespace before validating.
  const normalized = input.normalize("NFKC").trim();
  if (normalized.length === 0) return { valid: false, reason: "empty" };
  // Reject any control char (incl. CRLF, null byte) anywhere in the input.
  if (CONTROL_CHAR_RE.test(normalized)) return { valid: false, reason: "empty" };
  // Multiple @ is invalid — split must produce exactly 2 parts.
  const parts = normalized.split("@");
  if (parts.length === 1) return { valid: false, reason: "missing_at" };
  if (parts.length !== 2) return { valid: false, reason: "missing_at" };
  const [local = "", domain = ""] = parts;
  if (local.length === 0) return { valid: false, reason: "empty_local" };
  if (domain.length === 0) return { valid: false, reason: "empty_domain" };
  // RFC 5321: local-part ≤ 64 octets, domain ≤ 253 octets.
  if (local.length > 64) return { valid: false, reason: "empty_local" };
  if (domain.length > 253) return { valid: false, reason: "empty_domain" };
  if (!domain.includes(".")) return { valid: false, reason: "no_tld" };
  return { valid: true };
}

// Default timeout for DNS MX lookups. A slow nameserver should not hold the
// libuv threadpool indefinitely; 2s is well past the p99 of healthy nameservers.
const DEFAULT_MX_TIMEOUT_MS = 2000;

// --- MX resolver injection -------------------------------------------------
// The "real" resolver wraps node:dns/promises#resolveMx. Tests can swap this
// out via _setMxResolverForTests without mocking the dns module — clean and
// works under Bun's test runner.
export type MxResolver = (domain: string) => Promise<{ exchange: string; priority: number }[]>;

const defaultResolver: MxResolver = (domain) => resolveMx(domain);
let resolver: MxResolver = defaultResolver;

export function _setMxResolverForTests(r: MxResolver): void {
  resolver = r;
}
export function _restoreMxResolver(): void {
  resolver = defaultResolver;
}

export async function hasMxRecord(
  domain: string,
  timeoutMs: number = DEFAULT_MX_TIMEOUT_MS,
): Promise<MxResult> {
  // node:dns's resolveMx does not natively accept an AbortSignal across all
  // Node/Bun versions. Use a Promise.race against an AbortController timer so
  // we surface a "dns_timeout" we can log distinctly from NXDOMAIN/ENODATA.
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const records = await Promise.race([
      resolver(domain),
      new Promise<never>((_, reject) => {
        ac.signal.addEventListener("abort", () => reject(new Error("dns_timeout")));
      }),
    ]);
    return { found: records.length > 0, records };
  } catch (e) {
    const code = (e as { code?: string })?.code ?? (e as Error)?.message;
    if (code === "dns_timeout") {
      console.warn("MX lookup timeout for", domain);
    }
    return { found: false, records: [] };
  } finally {
    clearTimeout(timer);
  }
}

// --- MX cache + concurrent-lookup coalescing ------------------------------
// MX records change rarely (TTLs of hours/days are typical), so a 5-minute
// process-local cache is a safe correctness/cost tradeoff. 10k entries at
// ~200 bytes each is ~2MB of resident memory — trivial.
const MX_CACHE_TTL_MS = 5 * 60 * 1000;
const MX_CACHE_MAX = 10_000;

// Clock injection so tests can advance time deterministically across the
// cache's TTL boundary. The cache is rebuilt when the clock is swapped so
// the new now() applies to all subsequent entries.
let mxClock: () => number = Date.now;
let mxCache = new LruCache<string, MxResult>({
  max: MX_CACHE_MAX,
  ttlMs: MX_CACHE_TTL_MS,
  now: () => mxClock(),
});

// Coalesce concurrent in-flight lookups for the same domain. Without this,
// 100 simultaneous requests for gmail.com fire 100 DNS queries.
const mxInFlight = new Map<string, Promise<MxResult>>();

export function _setMxClockForTests(now: () => number): void {
  mxClock = now;
  mxCache = new LruCache<string, MxResult>({
    max: MX_CACHE_MAX,
    ttlMs: MX_CACHE_TTL_MS,
    now: () => mxClock(),
  });
  mxInFlight.clear();
}
export function _restoreMxClock(): void {
  mxClock = Date.now;
  mxCache = new LruCache<string, MxResult>({
    max: MX_CACHE_MAX,
    ttlMs: MX_CACHE_TTL_MS,
    now: () => mxClock(),
  });
  mxInFlight.clear();
}
export function _internalResetMxCacheForTests(): void {
  mxCache.clear();
  mxInFlight.clear();
}

export async function hasMxRecordCached(domain: string): Promise<MxResult> {
  const key = domain.toLowerCase();

  const cached = mxCache.get(key);
  if (cached) return cached;

  const existing = mxInFlight.get(key);
  if (existing) return existing;

  const promise = hasMxRecord(domain)
    .then((result) => {
      mxCache.set(key, result);
      mxInFlight.delete(key);
      return result;
    })
    .catch((e) => {
      // hasMxRecord swallows errors and returns found=false, so this branch
      // should be unreachable in practice. We still clear in-flight on any
      // synchronous throw so a permanent stuck slot is impossible.
      mxInFlight.delete(key);
      throw e;
    });

  mxInFlight.set(key, promise);
  return promise;
}

export async function validateEmail(email: string): Promise<EmailResponse> {
  const start = performance.now();
  const syntax = checkSyntax(email);
  if (!syntax.valid) {
    return {
      email,
      valid: false,
      reason: "syntax",
      signals: { syntax_ok: false, has_mx: false, disposable: false },
      processing_time_ms: Math.round(performance.now() - start),
    };
  }
  const domain = email.split("@")[1] ?? "";
  const disposable = isDisposableDomain(domain);
  const mx = await hasMxRecordCached(domain);

  let valid = true;
  let reason: EmailResponse["reason"] = "ok";
  if (!mx.found) {
    valid = false;
    reason = "no_mx";
  }
  // disposable is a signal, not a hard fail — match OpenLookup semantics

  return {
    email,
    valid,
    reason,
    signals: { syntax_ok: true, has_mx: mx.found, disposable },
    processing_time_ms: Math.round(performance.now() - start),
  };
}
