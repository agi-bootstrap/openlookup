// Shared backend test helpers: the app under test, key/org seeding, and a
// thin request helper. Imported by integration and route tests.
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { createOrg, linkKey } from "../../src/lib/credits";
import { app } from "../../src/server";

export { app };

export interface SeededKey {
  /** Plaintext bearer token — pass to callApi(). */
  token: string;
  /** sha256 hex of the token, as stored in api_keys / keys_orgs. */
  keyHash: string;
  /** The org linked to this key. */
  orgId: string;
}

let counter = 0;

/**
 * Insert an api_key row + an org, link them, and return a usable bearer token.
 *
 * @param plan            Plan name (starter | growth | professional |
 *                        enterprise | trial). Defaults to enterprise (1M
 *                        credits — enough for any single test).
 * @param includedCredits Override the plan's default credit allocation — e.g.
 *                        seed a near-empty org for insufficient-credit tests.
 */
export function seedKeyAndOrg(plan = "enterprise", includedCredits?: number): SeededKey {
  const db = getDb();
  counter += 1;
  const token = `lk_${counter.toString(16).padStart(48, "0")}`;
  const keyHash = hashApiKey(token);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    keyHash,
    `test-${counter}`,
    Date.now(),
  ]);
  const orgId = createOrg(plan, includedCredits);
  linkKey(keyHash, orgId);
  return { token, keyHash, orgId };
}

/**
 * Call the in-process Hono app. Omit `token` to exercise the unauthenticated
 * path. GET requests are sent without a body.
 *
 * @param extraHeaders  Optional additional headers merged on top of the
 *                      defaults. Useful in tests for e.g. X-Forwarded-For to
 *                      give each test group its own IP rate-limit bucket.
 */
export function callApi(
  path: string,
  body: unknown,
  token?: string,
  method = "POST",
  extraHeaders?: Record<string, string>,
): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (extraHeaders) Object.assign(headers, extraHeaders);
  return app.request(path, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}
