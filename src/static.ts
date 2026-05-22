import type { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DIST = resolve(process.cwd(), "web/dist");

export function mountSpa(app: Hono): void {
  // Hashed asset bundles (JS/CSS/img) are served straight from disk.
  app.use("/assets/*", serveStatic({ root: "./web/dist" }));

  // SPA fallback: any other GET that isn't an API route falls through to
  // here. Serve index.html so React Router can take over client-side.
  app.get("*", (c) => {
    // Only serve the HTML shell to navigations (requests that accept HTML).
    // A request for a missing asset or a stray JSON fetch should 404, not
    // receive the SPA shell.
    const accept = c.req.header("accept") ?? "";
    const isRoot = new URL(c.req.url).pathname === "/";
    if (!isRoot && !accept.includes("text/html")) return c.notFound();
    const index = resolve(DIST, "index.html");
    if (!existsSync(index)) {
      return c.text("web/dist/index.html missing — run `cd web && bun run build`", 503);
    }
    return c.html(readFileSync(index, "utf8"));
  });
}
