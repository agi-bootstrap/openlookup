import { test, expect, request } from "@playwright/test";

test("signup → create key → API call → see it in history", async ({ page, baseURL }) => {
  const email = `e2e+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("hunter22");
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.getByRole("link", { name: /api keys/i }).click();
  await page.getByRole("button", { name: /create new key/i }).click();
  await page.getByLabel(/label/i).fill("e2e");
  await page.getByRole("button", { name: /^create$/i }).click();
  const keyText = await page.locator("pre").first().innerText();
  expect(keyText).toMatch(/^lk_[0-9a-f]{48}$/);
  await page.getByRole("button", { name: /done/i }).click();

  // Hit the API directly with that key.
  const ctx = await request.newContext({ baseURL });
  const res = await ctx.post("/api/v1/phone", {
    headers: { authorization: `Bearer ${keyText}`, "content-type": "application/json" },
    data: { phone_number: "+14155552671" },
  });
  expect([200, 400]).toContain(res.status());

  await page.getByRole("link", { name: /lookups history/i }).click();
  await expect(page.getByText("/api/v1/phone")).toBeVisible({ timeout: 5000 });
});
