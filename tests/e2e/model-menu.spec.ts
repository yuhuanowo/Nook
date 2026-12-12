import { expect, test } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

// Model marks are served by Nook itself and the menu stays inside the companion panel.
for (const tag of ["", " @phone"]) {
  test(`model menu: own icons, inside the panel${tag}`, async ({ page }) => {
    test.setTimeout(120_000);
    const cdn: string[] = [];
    page.on("request", (r) => /jsdelivr|unpkg/.test(r.url()) && cdn.push(r.url()));
    await openRoom(page);
    await signUp(page, "小魚");
    await page.reload();
    await openRoom(page);
    await page.keyboard.press("a");
    const sheet = page.locator("#nook-companion");
    const trigger = sheet.getByRole("button", { name: "選模型" });
    await expect(trigger).toBeVisible();
    await trigger.click();
    const menu = page.getByRole("listbox", { name: "選模型" });
    await expect(menu).toBeVisible();
    await page.waitForTimeout(600);
    const mb = (await menu.boundingBox())!;
    const pb = (await sheet.boundingBox())!;
    expect(mb.x).toBeGreaterThanOrEqual(pb.x);
    expect(mb.x + mb.width).toBeLessThanOrEqual(pb.x + pb.width);
    const imgs = await menu
      .locator("img")
      .evaluateAll((els) => els.map((e) => ({ src: (e as HTMLImageElement).src, ok: (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0 })));
    expect(imgs.length).toBeGreaterThan(0);
    for (const i of imgs) {
      expect(new URL(i.src).pathname.startsWith("/yunui-icons/"), i.src).toBe(true);
      expect(i.ok, i.src).toBe(true);
    }
    expect(cdn).toEqual([]);
  });
}
