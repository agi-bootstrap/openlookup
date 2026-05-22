/**
 * Build tests/fixtures/onelookup-shapes.json — the sanitized parity contract.
 *
 * Reads the newest live-capture report under docs/comparison/reports/ (which is
 * gitignored and contains real PII) and emits, per endpoint, the sorted set of field paths within each response's `data` object 1Lookup returned — PATHS ONLY, all values stripped. The
 * emitted file is safe to commit and is what tests/integration/onelookup-
 * parity.test.ts asserts against.
 *
 * Run from the repo root:  bun scripts/build-onelookup-fixture.ts
 */
import { Glob } from "bun";

/** Cosmetic paths excluded from the parity contract (see spec §10). */
const IGNORE = new Set([
  "request.id",
  "request.timestamp",
  "request.processing_time_ms",
  "request.input",
  "metadata.cached_at",
]);

/** Set of dotted field paths in `obj`. Arrays of objects descend as `prefix[]`. */
export function flattenPaths(obj: unknown, prefix = ""): Set<string> {
  const paths = new Set<string>();
  if (obj !== null && typeof obj === "object" && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const p = prefix ? `${prefix}.${k}` : k;
      paths.add(p);
      for (const child of flattenPaths(v, p)) paths.add(child);
    }
  } else if (Array.isArray(obj)) {
    for (const item of obj) {
      if (item !== null && typeof item === "object" && !Array.isArray(item)) {
        for (const child of flattenPaths(item, `${prefix}[]`)) paths.add(child);
        break; // one object element captures the element shape
      }
    }
  }
  return paths;
}

interface CaptureReport {
  endpoints: Record<
    string,
    { onelookup: { status: number; body: unknown } }
  >;
}

/** Extract { endpoint -> sorted field paths } from a capture report. */
export function extractEndpointShapes(
  report: CaptureReport,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [name, e] of Object.entries(report.endpoints)) {
    const one = e.onelookup;
    if (one.status !== 200) continue; // skip uncapturable (e.g. mobile-finder)
    const body = one.body as { data?: unknown } | null;
    if (!body || typeof body !== "object" || !("data" in body)) continue;
    if (body.data === null || body.data === undefined) continue;
    const paths = [...flattenPaths(body.data)].filter((p) => !IGNORE.has(p));
    out[name] = paths.sort();
  }
  return out;
}

async function main(): Promise<void> {
  const glob = new Glob("docs/comparison/reports/capture-all-*.json");
  const files = [...glob.scanSync(".")].sort();
  if (files.length === 0) {
    console.error("No capture report found under docs/comparison/reports/");
    process.exit(1);
  }
  const latest = files[files.length - 1]!;
  const report = (await Bun.file(latest).json()) as CaptureReport;
  const shapes = extractEndpointShapes(report);
  await Bun.write(
    "tests/fixtures/onelookup-shapes.json",
    JSON.stringify(shapes, null, 2) + "\n",
  );
  console.log(
    `Wrote tests/fixtures/onelookup-shapes.json from ${latest} ` +
      `(${Object.keys(shapes).length} endpoints)`,
  );
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
