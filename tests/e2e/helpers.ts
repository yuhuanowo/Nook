import { expect, type Page } from "@playwright/test";

/** Open the room and wait until the scene and clock are in. */
export async function openRoom(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator(".nook-stage [role=timer], .nook-stage svg[role=img]").first()).toBeVisible();
  await page.waitForTimeout(600);
}

/** Make a throwaway email account and sign it in (skips the test when there's no database). */
export async function signUp(page: Page, name = "測試同學") {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
  if (!status.enabled || !status.email) return null;
  const r = await page.evaluate(
    async ({ email, name }) =>
      (await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123", name }) })).status,
    { email, name },
  );
  expect(r).toBe(200);
  return email;
}

/** The visible clock face (the style strip keeps neighbours mounted off screen). */
export async function visibleFace(page: Page) {
  return page.evaluateHandle(() =>
    [...document.querySelectorAll<HTMLElement>(".nook-stage [role=timer]")].find((e) => {
      const r = e.getBoundingClientRect();
      return r.right > 0 && r.left < innerWidth;
    }),
  );
}
