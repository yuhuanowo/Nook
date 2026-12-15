import { expect, test, type Page } from "@playwright/test";
import { openRoom, settled, still } from "./helpers";

/** Every button in the room's floating bars must be the topmost thing at its own centre (nothing lies over it). */
async function coveredButtons(page: Page) {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("[role=toolbar] button")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.right > innerWidth || r.left < 0) continue;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!top || !(top === el || el.contains(top))) bad.push(`${el.getAttribute("aria-label") ?? el.textContent} covered by ${top?.tagName}.${top?.className?.toString().slice(0, 40)}`);
    }
    return bad;
  });
}

for (const [w, h] of [
  [768, 1024],
  [820, 1180],
  [1024, 768],
  [390, 844],
] as const) {
  test(`@tablet ${w}×${h}: every dock button can be clicked, none lies under another bar`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await openRoom(page);
    // the dev-only issue badge is not part of the room
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    expect(await coveredButtons(page)).toEqual([]);
    // and the seven tools really open their panel when pressed (Music, Scenes, Together, Companion were unreachable at 768)
    for (const tool of [/任務/, /資料夾|文件庫|資料/, /音景/, /音樂/, /場景/, /一起讀/, /讀書夥伴/]) {
      const btn = page.getByRole("toolbar", { name: "工具" }).getByRole("button", { name: tool }).first();
      await expect(btn).toBeVisible();
      await btn.click();
      await expect(btn).toHaveAttribute("aria-expanded", "true");
      await btn.click();
      await expect(btn).toHaveAttribute("aria-expanded", "false");
    }
  });
}

test("@tablet 768×1024: with a panel open the clock keeps its size and nothing lies over its digits", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openRoom(page);
  await settled(page); // the entrance has played: this test measures the clock's place before and after a panel
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  const face = () =>
    page.evaluate(() => {
      const el = [...document.querySelectorAll<HTMLElement>(".nook-stage [role=timer]")].find((e) => {
        const r = e.getBoundingClientRect();
        return r.right > 0 && r.left < innerWidth;
      })!;
      const r = el.getBoundingClientRect();
      // sample the digits' box: no panel, sheet or widget may be the topmost thing over it (the stage itself ignores the pointer)
      const hits: string[] = [];
      for (const fx of [0.1, 0.5, 0.9])
        for (const fy of [0.3, 0.7]) {
          const top = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
          if (top?.closest(".nook-panel, #nook-companion, .nook-widget")) hits.push(`${top?.tagName}.${String(top?.className).slice(0, 30)}`);
        }
      return { w: r.width, h: r.height, left: r.left, right: r.right, hits };
    });
  const before = await face();
  for (const key of ["t", "g", "m"]) {
    await page.keyboard.press(key);
    // the widgets step out (a tablet has no room for them beside a panel); only then is the clock's place final
    await expect(page.locator(".nook-widget").first()).toHaveCSS("opacity", "0");
    await still(page);
    const panel = (await page.locator(".nook-panel").boundingBox())!;
    const now = await face();
    expect(now.hits, `panel ${key}`).toEqual([]);
    // sane size: not the 20px sliver it was squeezed to (it keeps well over half its width), whole on screen, clear of the panel
    expect(now.h).toBeGreaterThan(before.h * 0.6);
    expect(now.left).toBeGreaterThanOrEqual(panel.x + panel.width);
    expect(now.right).toBeLessThanOrEqual(768);
  }
  await page.keyboard.press("Escape");
  await still(page);
  await expect(page.locator(".nook-widget").first()).not.toHaveCSS("opacity", "0");
});

test("@tablet 768×1024: a panel opened while the room is still arriving leaves the clock on screen", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  // no waiting out the entrance: the panel opens before the widget layer has sized the clock once
  await openRoom(page);
  await page.keyboard.press("s");
  await expect(page.locator(".nook-panel")).toBeVisible();
  await expect(page.locator(".nook-widget").first()).toHaveCSS("opacity", "0");
  await settled(page);
  await expect.poll(async () => page.evaluate(() => document.querySelector(".nook-stage [role=timer]")!.getBoundingClientRect().right), { message: "the clock's right edge" }).toBeLessThanOrEqual(768);
  const panel = (await page.locator(".nook-panel").boundingBox())!;
  const left = await page.evaluate(() => document.querySelector(".nook-stage [role=timer]")!.getBoundingClientRect().left);
  expect(left).toBeGreaterThanOrEqual(panel.x + panel.width);
});
