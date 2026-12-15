import { expect, test } from "@playwright/test";
import { openRoom } from "./helpers";

test.describe("alarms and countdown", () => {
  test("a countdown rings full screen and can be stopped", async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "nook-alarms",
        JSON.stringify({ state: { alarms: [], pins: [{ id: "p", text: "e2e 釘著的話" }], countdown: { endsAt: Date.now() + 3000, left: null, total: 60000 }, checkedAt: Date.now() }, version: 1 }),
      ),
    );
    await openRoom(page);
    await expect(page.getByText("e2e 釘著的話")).toBeVisible();
    await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("alertdialog").getByText("倒數結束")).toBeVisible();
    await page.getByRole("button", { name: "關掉" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });

  test("an alarm that came due while the page was closed still shows, as missed", async ({ page }) => {
    // before any page script runs, or the live ticker writes its own state back over this
    await page.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const t = new Date(Date.now() - 30 * 60_000);
      const time = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
      localStorage.setItem(
        "nook-alarms",
        JSON.stringify({
          state: {
            alarms: [{ id: "a", kind: "alarm", label: "e2e 起床", time, days: [], on: true, armedAt: Date.now() - 3 * 3600_000 }],
            pins: [],
            countdown: null,
            checkedAt: Date.now() - 2 * 3600_000,
          },
          version: 1,
        }),
      );
    });
    await openRoom(page);
    const d = page.getByRole("alertdialog");
    await expect(d).toBeVisible();
    await expect(d.getByText("e2e 起床")).toBeVisible();
    await expect(d.getByText(/你不在的時候響過/)).toBeVisible();
    await page.getByRole("button", { name: "知道了" }).click();
    await expect(d).toHaveCount(0);
  });

  test("add an alarm from settings and see when it rings next", async ({ page }) => {
    await openRoom(page);
    await page.keyboard.press(",");
    await page.getByRole("dialog").getByText("鬧鐘與倒數", { exact: true }).first().click();
    await page.getByLabel("時間").fill("07:30");
    await page.getByLabel("名稱").fill("e2e 晨讀");
    await page.getByRole("button", { name: "加入" }).click();
    await expect(page.getByRole("dialog").getByText("e2e 晨讀")).toBeVisible();
    await expect(page.getByRole("dialog").getByText(/下次 (今天|明天) 07:30/)).toBeVisible();
  });
});
