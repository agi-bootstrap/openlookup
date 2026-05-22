import { z } from "zod";
import path from "node:path";

/**
 * Central, Zod-validated runtime configuration.
 *
 * Replaces scattered `process.env.X` reads with a single fail-fast object that
 * validates the entire environment at module load. Any bad/missing required
 * env var crashes the process here, before a single request is served, with
 * an actionable error.
 *
 * IMPORTANT: `DB_PATH` is passed through verbatim — the Zod schema accepts any
 * string, including `:memory:`. We deliberately do NOT `path.resolve()`
 * user-supplied values; resolution only applies to the default (when DB_PATH
 * is unset). This preserves the in-memory DB fast-path that tests rely on.
 */
const ConfigSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DB_PATH: z.string().default(path.resolve(import.meta.dir, "../data/openlookup.db")),
  GEOLITE2_PATH: z
    .string()
    .default(path.resolve(import.meta.dir, "../data/GeoLite2-City.mmdb")),
  // Comma-separated origin list. Parsed below into an array of trimmed,
  // non-empty strings. Empty/unset => no browser cross-origin allowed.
  ALLOWED_ORIGINS: z.string().default(""),
});

const parsed = ConfigSchema.safeParse(process.env);
if (!parsed.success) {
  // Throw instead of process.exit so test harnesses can surface the failure
  // with a readable trace and so module evaluation errors don't terminate
  // the entire Bun test run with no report.
  console.error("[config] invalid environment:", parsed.error.flatten());
  throw new Error("[config] invalid environment");
}

/**
 * Frozen, validated config singleton. Importers should reference fields by the
 * camelCase property names below (`config.port`, `config.dbPath`, etc.) — the
 * raw `process.env.*` form should not be read elsewhere in src/.
 *
 * The allowedOrigins array is itself frozen — Object.freeze is shallow, so a
 * second freeze prevents `config.allowedOrigins.push(...)` from succeeding.
 */
const allowedOrigins = Object.freeze(
  parsed.data.ALLOWED_ORIGINS.split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

export const config = Object.freeze({
  port: parsed.data.PORT,
  nodeEnv: parsed.data.NODE_ENV,
  dbPath: parsed.data.DB_PATH,
  geoLite2Path: parsed.data.GEOLITE2_PATH,
  allowedOrigins,
});
