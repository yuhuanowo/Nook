import { expect, test, type Page } from "@playwright/test";
import { openRoom, signUp } from "./helpers";

type W = { __nook: { ui: { getState: () => { setSettings: (v: boolean, t: string) => void } }; widgets: { getState: () => { add: (p: string, i: string, s?: string) => string } } } };

/** a signed-in person whose Google is connected (the server side is faked) */
async function googleLinked(page: Page, own: boolean) {
  const sent: { action: string; calendarId?: string; read?: string[] }[] = [];
  await page.route("**/api/calendar", async (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({
        json: {
          google: { configured: true, linked: true, calendarScope: true },
          presets: [],
          links: [
            {
              id: "g1",
              provider: "google",
              label: own ? "Google · 主要行事曆" : "Google 行事曆 · 窩 Nook",
              syncExams: true,
              syncTasks: true,
              lastSyncAt: Date.now(),
              lastError: null,
              calendarId: own ? "me@gmail.com" : "nook-cal",
              read: ["me@gmail.com"],
              own,
            },
          ],
        },
      });
    const b = r.request().postDataJSON();
    sent.push(b);
    if (b.action === "google-calendars")
      return r.fulfill({
        json: {
          calendars: [
            { id: "me@gmail.com", name: "me@gmail.com", primary: true, writable: true, color: "#4285f4" },
            { id: "school", name: "學校", primary: false, writable: true, color: "#0b8043" },
            { id: "holidays", name: "台灣的節慶假日", primary: false, writable: false, color: "#7986cb" },
            { id: "nook-cal", name: "窩 Nook", primary: false, writable: true },
          ],
        },
      });
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/calendar/sync", (r) => r.fulfill({ json: { results: [] } }));
  return sent;
}

test.describe("Google Calendar: your own calendars", () => {
  test("pick which calendar Nook writes into and which ones it shows; the old 窩 Nook calendar can go", async ({ page }) => {
    await openRoom(page);
    test.skip(!(await signUp(page, "行事曆同學")), "needs DATABASE_URL and email sign-in");
    const sent = await googleLinked(page, false);
    await openRoom(page);
    await page.evaluate(() => (window as unknown as W).__nook.ui.getState().setSettings(true, "account"));
    const d = page.getByRole("dialog");
    await expect(d.getByText("現在寫在 Nook 之前幫你建的「窩 Nook」行事曆")).toBeVisible();
    await page.waitForTimeout(500);
    if (process.env.SHOT) await d.getByText("寫入到").locator("xpath=ancestor::div[contains(@class,'border-b')][1]").screenshot({ path: process.env.SHOT });
    // only writable calendars to write into
    await d.getByRole("combobox", { name: "Nook 寫入的行事曆" }).click();
    await expect(page.getByRole("option", { name: "台灣的節慶假日" })).toHaveCount(0);
    await page.getByRole("option", { name: /me@gmail.com（主要）/ }).click();
    await expect.poll(() => sent.find((x) => x.action === "google-set")).toMatchObject({ calendarId: "me@gmail.com", read: ["me@gmail.com"] });
    // show the school calendar too
    await d.getByRole("checkbox", { name: "在 Nook 顯示「學校」" }).click();
    await expect.poll(() => sent.filter((x) => x.action === "google-set").at(-1)?.read).toEqual(["me@gmail.com", "school"]);
  });

  test("the old 窩 Nook calendar, once Nook writes elsewhere, can be deleted", async ({ page }) => {
    await openRoom(page);
    test.skip(!(await signUp(page, "行事曆同學")), "needs DATABASE_URL and email sign-in");
    const sent = await googleLinked(page, true);
    await openRoom(page);
    await page.evaluate(() => (window as unknown as W).__nook.ui.getState().setSettings(true, "account"));
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "刪除它" }).click();
    await expect.poll(() => sent.find((x) => x.action === "google-delete-nook-calendar")).toMatchObject({ calendarId: "nook-cal" });
  });

  test("the calendar widget shows your events (read only): the next one today on the small one", async ({ page }) => {
    await openRoom(page);
    test.skip(!(await signUp(page, "行事曆同學")), "needs DATABASE_URL and email sign-in");
    const later = Date.now() + 3_600_000;
    await page.route("**/api/calendar/events**", (r) =>
      r.fulfill({ json: { events: [{ id: "g:x:1", title: "社團幹部會議", allDay: false, start: later, end: later + 3_600_000, calendar: "主要行事曆", color: "#4285f4" }], errors: [] } }),
    );
    await openRoom(page);
    await page.evaluate(() => (window as unknown as W).__nook.widgets.getState().add("home", "calendar", "s"));
    await expect(page.locator("[data-widget=calendar]")).toContainText("社團幹部會議");
  });
});
