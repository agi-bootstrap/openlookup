import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { config } from "./config";
import { apiKeyMiddleware, flushKeyCache } from "./middleware/apiKey";
import {
  failedAuthRateLimit,
  ipRateLimit,
  keyRateLimit,
} from "./middleware/rateLimit";
import { sessionMiddleware, requireSession } from "./middleware/session";
import { requestLogMiddleware } from "./middleware/requestLog";
import { webAuthRoute } from "./routes/web-auth";
import { webKeysRoute } from "./routes/web-keys";
import { webLookupsRoute } from "./routes/web-lookups";
import { phoneRoute } from "./routes/validate-phone";
import { emailRoute } from "./routes/validate-email";
import { ipRoute } from "./routes/validate-ip";
import { apiV1Route } from "./routes/api-v1";
import { discoveryRoute } from "./routes/discovery";
import { demoRoute } from "./routes/demo";
import { sitemapRoute } from "./routes/sitemap";
import { mcpRoute } from "./mcp/http-transport";
import { geoIpReady } from "./validators/ip";
import { mountSpa } from "./static";
import { setVendorAdapter } from "./wire-format/vendor";
import { loadVendorConfig, hasAnyVendor } from "./wire-format/vendor-config";
import { HttpVendorAdapter } from "./wire-format/vendors/http-vendor-adapter";

export const app = new Hono();

// Wire real vendor data sources when their keys are configured (see
// .env.example). With no keys, NullVendorAdapter stays active and every
// vendor-backed field is null. The test preload strips vendor keys, so the
// suite always runs against NullVendorAdapter.
const vendorConfig = loadVendorConfig();
if (hasAnyVendor(vendorConfig)) {
  setVendorAdapter(new HttpVendorAdapter(vendorConfig));
}

// Global error handler. Logs the real error to stderr but returns only an
// opaque envelope to clients (no stack traces, no internal messages). Matches
// OpenLookup's {success, error: {message, code, type}} shape for parity.
app.onError((err, c) => {
  console.error("[error]", err);
  return c.json(
    {
      success: false,
      error: {
        message: "internal_error",
        code: "INTERNAL_ERROR",
        type: "server_error",
      },
    },
    500,
  );
});

// Structured request logging. Hono's built-in `logger` middleware emits two
// lines per request:
//   <-- METHOD /path                  (incoming)
//   --> METHOD /path STATUS elapsed   (outgoing)
//
// IMPORTANT: the stock logger does NOT include any request headers in its
// output — Authorization, cookies, and Bearer tokens are never logged. We
// rely on this for security, so a future swap to a more verbose logger must
// re-verify header redaction.
//
// Placed BEFORE secureHeaders so even malformed requests that short-circuit
// later in the chain (e.g. failed body parsing) still produce a log line.
app.use("*", logger((message, ...rest) => console.log("[http]", message, ...rest)));

// Secure headers (CSP, X-Frame-Options, X-Content-Type-Options, etc.) on every
// response. Applied globally — even GET /health benefits.
app.use("*", secureHeaders());

app.get("/health", (c) => c.json({ ok: true }));

// Discovery surface (llms.txt, well-known descriptors, manifest, openapi).
// Mounted BEFORE any /api/v1 middleware so agents can fetch it unauthenticated.
// Discovery responses are static and have no credit/auth implications.
app.route("/", discoveryRoute);

// SEO surface — sitemap.xml + robots.txt. Same "public, no auth, mount before
// the SPA fallback" treatment as discovery; routes are listed in
// 1lookup-market-research/tier-1-execution-plan.md Phase 3.
app.route("/", sitemapRoute);

// CORS allowlist for /v1/*. Parsed once from `config.allowedOrigins`
// (the validated, comma-split projection of the `ALLOWED_ORIGINS` env var).
// Empty/unset => deny all browser cross-origin requests (server-to-server
// callers without Origin are unaffected).
const v1 = new Hono();
v1.use(
  "/*",
  cors({
    origin: (origin) => {
      if (!origin) return null;
      if (config.allowedOrigins.length === 0) return null;
      return config.allowedOrigins.includes(origin) ? origin : null;
    },
    allowMethods: ["POST", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type"],
    maxAge: 600,
  }),
);
// Validation responses must never be cached — they reflect live signal lookups
// (MX records, GeoIP) and may contain user-controlled input echoed back.
v1.use("/validate/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});
// Rate-limit order matters:
//   1. ipRateLimit          — cheapest gate, blocks high-volume sources first.
//   2. failedAuthRateLimit  — bounds brute-force attempts before they cost a DB query.
//   3. apiKeyMiddleware     — DB lookup; populates 401 status when bad key.
//   4. keyRateLimit         — only meaningful after auth succeeds (we know the key).
v1.use("/validate/*", ipRateLimit);
v1.use("/validate/*", failedAuthRateLimit);
v1.use("/validate/*", apiKeyMiddleware);
v1.use("/validate/*", keyRateLimit);
v1.route("/validate/phone", phoneRoute);
v1.route("/validate/email", emailRoute);
v1.route("/validate/ip", ipRoute);

app.route("/v1", v1);

// OpenLookup-compatible surface mounted at /api/v1/*.
//
// Same middleware order as /v1 (ipRateLimit -> failedAuthRateLimit ->
// apiKeyMiddleware -> keyRateLimit) so brute-force and per-key throttles
// apply equally. CORS uses the same allowlist. Responses use OpenLookup's
// canonical envelope shape (success/data/{request,insights,classification,
// metadata,recommendations,risk_assessment}).
// Public, unauthenticated demo endpoint for the marketing site's live widget.
// IP-rate-limited; scoped to phone/email/IP — pure format/metadata validators
// with no paid feeds and no stored PII. Registered BEFORE /api/v1 so the
// authed catch-all in apiV1Route never shadows /api/v1/demo/*.
const demo = new Hono();
demo.use("/*", ipRateLimit);
demo.route("/", demoRoute);
app.route("/api/v1/demo", demo);

const apiV1 = new Hono();
apiV1.use(
  "/*",
  cors({
    origin: (origin) => {
      if (!origin) return null;
      if (config.allowedOrigins.length === 0) return null;
      return config.allowedOrigins.includes(origin) ? origin : null;
    },
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type"],
    maxAge: 600,
  }),
);
apiV1.use("/*", requestLogMiddleware);
apiV1.use("/*", ipRateLimit);
apiV1.use("/*", failedAuthRateLimit);
apiV1.use("/*", apiKeyMiddleware);
apiV1.use("/*", keyRateLimit);
apiV1.route("/", apiV1Route);
app.route("/api/v1", apiV1);

// Web shell surface mounted at /web/*. Same SQLite DB as /api/v1.
// - ipRateLimit on every request (network-level brute-force gate).
// - failedAuthRateLimit only on /login (signup is rate-limited at IP layer
//   and by per-IP retry caps; we don't want the failed-auth bucket counting
//   against new accounts).
// - sessionMiddleware always parses cookies; routes opt into requireSession
//   when they need a user.
const web = new Hono();
web.use("/*", ipRateLimit);
web.use("/login", failedAuthRateLimit);
web.use("/*", sessionMiddleware);
web.route("/", webAuthRoute);
const keys = new Hono();
keys.use("*", requireSession);
keys.route("/", webKeysRoute);
web.route("/api-keys", keys);
const lookups = new Hono();
lookups.use("*", requireSession);
lookups.route("/", webLookupsRoute);
web.route("/lookups", lookups);
app.route("/web", web);

// MCP Streamable HTTP transport at /mcp. Same auth + rate-limit chain as
// /api/v1 — an MCP HTTP caller must present Authorization: Bearer lk_...
// (env-var path in claude_desktop_config.json's stdio entrypoint).
const mcp = new Hono();
mcp.use(
  "/*",
  cors({
    origin: (origin) => {
      if (!origin) return null;
      if (config.allowedOrigins.length === 0) return null;
      return config.allowedOrigins.includes(origin) ? origin : null;
    },
    allowMethods: ["POST", "GET", "DELETE", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type", "Mcp-Session-Id"],
    maxAge: 600,
  }),
);
mcp.use("/*", ipRateLimit);
mcp.use("/*", failedAuthRateLimit);
mcp.use("/*", apiKeyMiddleware);
mcp.use("/*", keyRateLimit);
mcp.route("/", mcpRoute);
app.route("/mcp", mcp);

// Internal control-plane endpoints. Auth-gated by the same API key middleware
// as /v1 — we don't run a separate admin auth scheme. Currently exposes only
// /flush-key-cache for explicit cache invalidation after a key revocation,
// but is the natural home for future operator endpoints (stats, drain, etc.).
//
// No rate limit is applied here intentionally: the only callers are operator
// scripts that run rarely (on revocation), and per-IP/per-key limits are
// undesirable when an operator is racing to invalidate a leaked key.
const internal = new Hono();
internal.use("/*", apiKeyMiddleware);
internal.post("/flush-key-cache", (c) => {
  const cleared = flushKeyCache();
  return c.json({ success: true, data: { cleared } });
});
app.route("/internal", internal);

// SPA + static assets. Registered last so the catch-all GET * never shadows
// the API mounts above.
mountSpa(app);

const port = config.port;
if (import.meta.main) {
  // Probe GeoLite2 at startup. In production we want to fail fast on missing/
  // corrupt DB (silent country=null on every IP lookup is worse than a hard
  // stop). In dev we degrade: log a warning and let the rich IP validator
  // return confidence_level=50 + country_code="ZZ" responses, so other
  // endpoints stay usable for local development.
  try {
    await geoIpReady();
  } catch (e) {
    if (config.nodeEnv === "production") {
      console.error("[server] GeoLite2 unavailable in production — refusing to start");
      throw e;
    }
    console.warn(
      `[server] GeoLite2 unavailable (${(e as Error).message}). IP lookups will degrade gracefully. ` +
        `In production this would be a hard fail.`,
    );
  }
  console.log(`Server listening on http://localhost:${port}`);
  const server = Bun.serve({
    port,
    fetch: app.fetch,
    idleTimeout: 30,
    // Validation request bodies are tiny JSON ({"email":"..."} etc.).
    // 4KB ceiling defends against accidental + malicious oversized bodies.
    maxRequestBodySize: 4 * 1024,
    development: config.nodeEnv !== "production",
  });

  // Graceful shutdown on SIGTERM/SIGINT.
  //
  // Bun.serve()'s `server.stop()` (no arg) stops accepting new connections but
  // lets in-flight requests finish naturally. `server.stop(true)` would
  // ABORT in-flight requests — we explicitly do NOT pass true so that
  // already-running validations get to return a clean response.
  //
  // We layer a 25-second hard-kill fallback on top, so a wedged in-flight
  // request can't keep the process alive past 25s of drain time. .unref() on
  // the timeout so it doesn't itself extend the event loop.
  const SHUTDOWN_HARD_TIMEOUT_MS = 25_000;
  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      // A second signal during drain — escalate to immediate exit.
      console.error(`[server] second ${signal} during shutdown, exiting now`);
      process.exit(1);
    }
    shuttingDown = true;
    console.log(`[server] received ${signal}, draining…`);
    server
      .stop()
      .then(() => {
        console.log("[server] drained, exiting");
        process.exit(0);
      })
      .catch((e: unknown) => {
        console.error("[server] drain failed:", e);
        process.exit(1);
      });
    setTimeout(() => {
      console.error(
        `[server] drain timed out after ${SHUTDOWN_HARD_TIMEOUT_MS / 1000}s, exiting forcefully`,
      );
      process.exit(1);
    }, SHUTDOWN_HARD_TIMEOUT_MS).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  // Top-level error handlers. Node best practice: do not attempt to keep
  // running on undefined post-error state — log the cause and exit so a
  // process supervisor (systemd, k8s, etc.) restarts the process cleanly.
  process.on("uncaughtException", (err) => {
    console.error("[uncaughtException]", err);
    process.exit(1);
  });
  process.on("unhandledRejection", (reason) => {
    console.error("[unhandledRejection]", reason);
    process.exit(1);
  });
}
