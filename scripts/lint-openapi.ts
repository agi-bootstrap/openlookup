import { spawn } from "node:child_process";

const args = ["spectral", "lint", "openapi.json", "--ruleset", ".spectral.yaml", "--format", "stylish"];
const child = spawn("bunx", args, { stdio: "inherit" });

child.on("error", (err) => {
  console.error("[lint-openapi] failed to spawn bunx:", err.message);
  process.exit(1);
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});
