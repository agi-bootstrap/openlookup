/**
 * Pure path-extraction utilities used by the wire-shape parity tests.
 *
 * `flattenPaths` walks any JSON-shaped value and returns the set of dotted
 * field paths it contains (`a.b.c`, `list[].x`, …). `extractEndpointShapes`
 * applies it to a capture report — a `{ endpoints: { <name>: { onelookup:
 * { status, body } } } }` structure — and returns a sorted list of paths per
 * endpoint where the captured status is 200.
 *
 * No I/O. No data dependencies. Tests import from here so they can run
 * without any private capture artifacts present.
 */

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

const IGNORE = new Set<string>();

/** Extract { endpoint -> sorted field paths } from a capture report. */
export function extractEndpointShapes(
  report: CaptureReport,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [name, e] of Object.entries(report.endpoints)) {
    const one = e.onelookup;
    if (one.status !== 200) continue;
    const body = one.body as { data?: unknown } | null;
    if (!body || typeof body !== "object" || !("data" in body)) continue;
    if (body.data === null || body.data === undefined) continue;
    const paths = [...flattenPaths(body.data)].filter((p) => !IGNORE.has(p));
    out[name] = paths.sort();
  }
  return out;
}
