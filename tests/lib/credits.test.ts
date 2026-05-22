// Run with an in-memory DB so this suite doesn't touch the real ledger.
process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import {
  createOrg,
  linkKey,
  deduct,
  grant,
  currentBalance,
  getOrgForKeyHash,
  getOrgForKey,
  getPlanDefault,
} from "../../src/lib/credits";
import { hashApiKey } from "../../src/middleware/apiKey";

describe("credits ledger", () => {
  let orgId: string;
  beforeAll(() => {
    orgId = createOrg("trial");
  });

  it("trial plan defaults to 100 credits", () => {
    expect(currentBalance(orgId)).toBe(100);
  });

  it("deducts atomically when balance is sufficient", () => {
    const r = deduct(orgId, 30);
    expect(r.ok).toBe(true);
    expect(r.remaining).toBe(70);
  });

  it("rejects deduction when balance is insufficient", () => {
    const r = deduct(orgId, 1_000_000);
    expect(r.ok).toBe(false);
    expect(r.remaining).toBe(70);
  });

  it("grants top-ups", () => {
    expect(grant(orgId, 50)).toBe(120);
  });

  it("amount=0 deduct is a no-op success", () => {
    const r = deduct(orgId, 0);
    expect(r.ok).toBe(true);
    expect(r.remaining).toBe(120);
    // Balance must NOT change for zero-cost deduction
    expect(currentBalance(orgId)).toBe(120);
  });

  it("amount=-1 (negative) deduct is a no-op success (amount <= 0 boundary)", () => {
    const before = currentBalance(orgId);
    const r = deduct(orgId, -1);
    expect(r.ok).toBe(true);
    expect(r.remaining).toBe(before);
    expect(currentBalance(orgId)).toBe(before);
  });

  it("amount=1 does deduct (boundary: exactly 1 is not <=0)", () => {
    const before = currentBalance(orgId);
    const r = deduct(orgId, 1);
    expect(r.ok).toBe(true);
    expect(r.remaining).toBe(before - 1);
    expect(currentBalance(orgId)).toBe(before - 1);
  });

  it("links a key hash to an org and resolves it back", () => {
    const keyHash = hashApiKey("lk_" + "a".repeat(48));
    linkKey(keyHash, orgId);
    const row = getOrgForKeyHash(keyHash);
    expect(row?.org_id).toBe(orgId);
    expect(row?.plan).toBe("trial");
  });

  it("resolves plaintext key to org via hash", () => {
    const plain = "lk_" + "b".repeat(48);
    linkKey(hashApiKey(plain), orgId);
    const row = getOrgForKey(plain);
    expect(row?.org_id).toBe(orgId);
  });

  it("unknown key returns null", () => {
    expect(getOrgForKeyHash("nope")).toBeNull();
  });

  it("starter plan defaults to 20,000", () => {
    const id = createOrg("starter");
    expect(currentBalance(id)).toBe(20_000);
  });

  it("growth plan defaults to 85,000", () => {
    const id = createOrg("growth");
    expect(currentBalance(id)).toBe(85_000);
  });

  it("explicit included value overrides plan default", () => {
    const id = createOrg("starter", 99_999);
    expect(currentBalance(id)).toBe(99_999);
  });

  it("professional plan defaults to 250,000", () => {
    const id = createOrg("professional");
    expect(currentBalance(id)).toBe(250_000);
  });

  it("enterprise plan defaults to 1,000,000", () => {
    const id = createOrg("enterprise");
    expect(currentBalance(id)).toBe(1_000_000);
  });

  it("unknown plan defaults to 100", () => {
    const id = createOrg("nonexistent-plan");
    expect(currentBalance(id)).toBe(100);
  });
});

describe("getPlanDefault", () => {
  it("returns 20,000 for starter", () => {
    expect(getPlanDefault("starter")).toBe(20_000);
  });

  it("returns 85,000 for growth", () => {
    expect(getPlanDefault("growth")).toBe(85_000);
  });

  it("returns 250,000 for professional", () => {
    expect(getPlanDefault("professional")).toBe(250_000);
  });

  it("returns 1,000,000 for enterprise", () => {
    expect(getPlanDefault("enterprise")).toBe(1_000_000);
  });

  it("returns 100 for trial", () => {
    expect(getPlanDefault("trial")).toBe(100);
  });

  it("returns 100 (not 0 or undefined) for unknown plan (fallback)", () => {
    expect(getPlanDefault("unknown-plan")).toBe(100);
  });
});
