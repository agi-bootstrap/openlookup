import { test, expect } from "@playwright/test";

test("sign up → create two API keys → revoke one → verify list → check account page", async ({ page }) => {
  const email = `e2e+keys-${Date.now()}@example.com`;

  // ── Sign up ──────────────────────────────────────────────────────────────
  await page.goto("/signup");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("hunter22");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // ── Navigate to API Keys page ────────────────────────────────────────────
  await page.getByRole("link", { name: /api keys/i }).click();
  await expect(page).toHaveURL(/\/api-keys/);
  await expect(page.getByRole("heading", { name: /api keys/i })).toBeVisible();

  // ── Create first key ─────────────────────────────────────────────────────
  await page.getByRole("button", { name: /create new key/i }).click();
  await page.getByLabel(/label/i).fill("key-one");
  await page.getByRole("button", { name: /^create$/i }).click();
  const firstKeyText = await page.locator("pre").first().innerText();
  expect(firstKeyText).toMatch(/^lk_[0-9a-f]{48}$/);
  await page.getByRole("button", { name: /done/i }).click();

  // Confirm first key row appears in the table
  await expect(page.getByRole("cell", { name: "key-one" })).toBeVisible();

  // ── Create second key ─────────────────────────────────────────────────────
  await page.getByRole("button", { name: /create new key/i }).click();
  await page.getByLabel(/label/i).fill("key-two");
  await page.getByRole("button", { name: /^create$/i }).click();
  const secondKeyText = await page.locator("pre").first().innerText();
  expect(secondKeyText).toMatch(/^lk_[0-9a-f]{48}$/);
  // The two keys should be distinct
  expect(secondKeyText).not.toBe(firstKeyText);
  await page.getByRole("button", { name: /done/i }).click();

  // Confirm both key rows appear in the table
  await expect(page.getByRole("cell", { name: "key-one" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "key-two" })).toBeVisible();

  // Both keys should show as Active initially
  const activeStatuses = page.getByText("Active");
  await expect(activeStatuses).toHaveCount(2);

  // ── Revoke the first key ─────────────────────────────────────────────────
  // Click the Revoke button in the row that contains "key-one"
  const keyOneRow = page.getByRole("row").filter({ hasText: "key-one" });
  await keyOneRow.getByRole("button", { name: /revoke/i }).click();

  // The key-one row should now show "Revoked" status
  await expect(keyOneRow.getByText("Revoked")).toBeVisible();

  // The Revoke button should no longer appear in that row
  await expect(keyOneRow.getByRole("button", { name: /revoke/i })).not.toBeVisible();

  // key-two should still be Active and still have its Revoke button
  const keyTwoRow = page.getByRole("row").filter({ hasText: "key-two" });
  await expect(keyTwoRow.getByText("Active")).toBeVisible();
  await expect(keyTwoRow.getByRole("button", { name: /revoke/i })).toBeVisible();

  // ── Visit Account page and verify plan / credits render ──────────────────
  await page.getByRole("link", { name: /account/i }).click();
  await expect(page).toHaveURL(/\/account/);
  await expect(page.getByRole("heading", { name: /account/i })).toBeVisible();

  // The user's email should be shown in the profile card (inside a <dd> element)
  await expect(page.locator("dd").filter({ hasText: email })).toBeVisible();

  // Plan and credits fields should render (values depend on seeded org data)
  await expect(page.getByText(/plan/i)).toBeVisible();
  await expect(page.getByText(/credits remaining/i)).toBeVisible();
  await expect(page.getByText(/credits \/ cycle/i)).toBeVisible();
});
