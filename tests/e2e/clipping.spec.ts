import { expect, test } from "./fixtures";
import { openRoom, settled } from "./helpers";

/** Every control in an open panel is fully inside the visible card — nothing cut off. */
async function clipped(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>(".nook-panel")!;
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(".nook-panel button, .nook-panel [role=slider], .nook-panel input")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // check against every ancestor that clips (the card, the height animator, scroll lists…)
      for (let p: HTMLElement | null = el.parentElement; p && p !== panel.parentElement; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const c = p.getBoundingClientRect();
        const scrolls = p.scrollHeight > p.clientHeight + 2 && /(auto|scroll)/.test(cs.overflowY);
        if (r.bottom <= c.top || r.top >= c.bottom) break; // scrolled out of view: fine
        const cutX = r.left < c.left - 0.5 || r.right > c.right + 0.5;
        const cutY = !scrolls && (r.top < c.top - 0.5 || r.bottom > c.bottom + 0.5);
        if (cutX || cutY) {
          out.push(`${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 12) || el.tagName} cut by .${(p.className || p.tagName).toString().split(" ")[0]}`);
          break;
        }
        // inside a scrolling list, what's beyond its edge is just scrolled away
        if (scrolls) break;
      }
    }
    return out;
  });
}

// one test per panel: each checks on its own (and says which one is cut), instead of five panels in one
// test that ran past its time on a slow machine
for (const tag of ["", " @phone"])
  for (const name of ["任務", "音景", "音樂", "場景", "一起讀"])
    test(`nothing in the ${name} panel is cut off${tag}`, async ({ page }) => {
      await page.addInitScript(() => {
        if (sessionStorage.getItem("seeded")) return;
        sessionStorage.setItem("seeded", "1");
        // music at full volume: the slider thumb sits at the very end
        localStorage.setItem("nook-music", JSON.stringify({ state: { source: "generative", volume: 1, mood: "chill" }, version: 1 }));
      });
      await openRoom(page);
      await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
      await expect(page.locator(".nook-panel")).toBeVisible();
      await settled(page);
      // the panel's content sizes itself by script after it arrives (a lazy part, a font): what counts is
      // that it ends with nothing cut, so a frame mid-way is waited out, a lasting cut still fails
      await expect.poll(() => clipped(page), { message: `${name} panel` }).toEqual([]);
    });
