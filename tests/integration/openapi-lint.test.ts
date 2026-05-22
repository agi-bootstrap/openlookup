import { describe, it, expect } from "bun:test";
import { spawnSync } from "node:child_process";

describe("openapi.json passes Spectral lint", () => {
  it("bun run lint:openapi exits 0 on the committed spec", () => {
    const r = spawnSync("bun", ["run", "lint:openapi"], { encoding: "utf8" });
    if (r.status !== 0) {
      console.error(r.stdout);
      console.error(r.stderr);
    }
    expect(r.status).toBe(0);
  }, 30_000); // Spectral cold-start can take ~5s
});
