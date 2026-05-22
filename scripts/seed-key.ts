import { randomBytes } from "node:crypto";
import { getDb } from "../src/lib/db";
import { hashApiKey } from "../src/middleware/apiKey";
import { createOrg, linkKey } from "../src/lib/credits";

// Plaintext key format: lk_ + 48 hex chars (24 random bytes → 48 hex).
const plaintext = `lk_${randomBytes(24).toString("hex")}`;
const keyHash = hashApiKey(plaintext);

// "lk_" + first 6 hex chars — matches the web UI's masked-key display.
const prefixHint = plaintext.slice(0, 9);

const db = getDb();
db.run("INSERT INTO api_keys (key, label, created_at, prefix_hint) VALUES (?, ?, ?, ?)", [
  keyHash,
  "local-dev",
  Date.now(),
  prefixHint,
]);

// Default to the "growth" plan (85,000 credits/mo) for newly minted dev keys.
// Matches OpenLookup's "most popular" tier and gives plenty of headroom for
// local development without needing to top-up the ledger.
const plan = process.env.SEED_PLAN ?? "growth";
const orgId = createOrg(plan);
linkKey(keyHash, orgId);

console.log(`Created API key (PLAINTEXT — save this now, it is NOT stored):`);
console.log(plaintext);
console.log(`\nLinked to org ${orgId} on plan "${plan}".`);
console.log(`\nAdd to your .env:\nLOCAL_API_KEY=${plaintext}`);
