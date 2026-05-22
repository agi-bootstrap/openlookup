# Production Deployment Checklist

This document outlines what to verify before deploying OpenLookup to production.

## Environment

- [ ] `.env` is `chmod 600` (owner read-write only)
- [ ] `.env` is in `.gitignore` (already configured)
- [ ] `LOCAL_API_KEY` is generated via `bun run seed:key` and stored securely
- [ ] `NODE_ENV=production` is set (handled by `bun run start`)
- [ ] `PORT` is set (defaults 3000)
- [ ] `DB_PATH` points to a persistent volume (default: `data/openlookup.db`)
- [ ] `GEOLITE2_PATH` points to a valid MaxMind GeoLite2-City.mmdb file
- [ ] `ALLOWED_ORIGINS` is set to your real frontend origin(s) — comma-separated. Empty = no browser CORS access.

## Networking

- [ ] TLS termination is configured (Caddy, nginx, or platform-managed)
- [ ] The bun process binds to localhost only — the TLS terminator handles public traffic
- [ ] Health checks point to `GET /health` (returns `{ok: true}`, no auth required)

## Security

- [ ] API keys are rotated quarterly
- [ ] API keys are revoked via the DB (set `revoked = 1`) then `/internal/flush-key-cache` is called
- [ ] Failed-auth rate limiter is monitored — sustained high counts may indicate scraping
- [ ] Logs are shipped to a central aggregator; default `bun src/server.ts` writes only to stdout

## Monitoring

- [ ] Stdout logs are captured (look for `[error]`, `[uncaughtException]`, `[unhandledRejection]`)
- [ ] Rate-limit 429s are tracked (per-IP, per-key, failed-auth)

## Capacity

- [ ] MX cache (5min TTL, 10k entries) sits in process memory — ~1-2 MB per instance
- [ ] API key positive cache (60s TTL) — sub-MB
- [ ] MaxMind GeoLite2-City.mmdb — ~70 MB resident memory per worker
- [ ] Bun.serve maxRequestBodySize = 4KB — sufficient for validation requests

## Shutdown

- [ ] Process is run under a supervisor (systemd, k8s, docker) that sends SIGTERM, not SIGKILL
- [ ] Graceful drain is allowed up to 25 seconds before hard kill

## Known limitations

- X-Forwarded-For is currently trusted naively. If running behind a proxy that doesn't strip client-supplied XFF, attackers can bypass per-IP rate limiting. Configure your edge to overwrite XFF.
- The `data/openlookup.db` file stores hashed API keys but is still sensitive (revocation state, key existence). Ensure file permissions are 0600 (the server attempts chmod at startup) and the parent directory is private.
- GeoLite2 license forbids using it in a fraud-detection service offered to third parties. Replace with a commercial provider before commercializing fraud features.
