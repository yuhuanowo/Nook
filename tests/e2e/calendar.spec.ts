/**
 * Two-way calendar sync through the real app, against a real CalDAV server.
 * Needs Radicale (docs/CALENDAR.md) and NOOK_CALDAV_ALLOW_PRIVATE=1 on the dev server:
 *   CALDAV_TEST_URL=http://localhost:5232 CALDAV_TEST_USER=nook CALDAV_TEST_PASS=… pnpm test:e2e calendar
 */
import { expect, test, type Page } from "@playwright/test";
import { DAVClient } from "tsdav";
import { openRoom, signUp } from "./helpers";

const url = process.env.CALDAV_TEST_URL;
const user = process.env.CALDAV_TEST_USER ?? "";
const pass = process.env.CALDAV_TEST_PASS ?? "";

/** Push rows to the server the way a device does, and return what the server has. */
const sync = (page: Page, changes: Record<string, unknown[]> = {}) =>
  page.evaluate(async (changes) => (await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ since: 0, changes }) })).json(), changes);

test.describe("calendar sync", () => {
  test.skip(!url, "needs CALDAV_TEST_URL (a CalDAV server)");

  test("connect a CalDAV calendar: exams go up, an edit and a new event in the calendar come back", async ({ page }) => {
    test.setTimeout(90_000);
    await openRoom(page);
    const email = await signUp(page, "行事曆同學");
    test.skip(!email, "no database");
    await page.reload();
    await openRoom(page);

    // an exam on the server, as if added on this device
    const at = Date.UTC(2026, 11, 28, 1, 0);
    const now = Date.now();
    await sync(page, { exams: [{ id: `ex-${now}`, name: "線性代數期末", at, subjectId: null, createdAt: now, updatedAt: now, deletedAt: null }] });

    // 設定 → 帳號 → 行事曆 → 其他 CalDAV
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "想做什麼？" }).fill("帳號");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "其他 CalDAV" }).click();
    await page.getByLabel("伺服器網址").fill(url!);
    await page.getByLabel("帳號", { exact: true }).fill(user);
    await page.getByLabel("密碼", { exact: true }).fill(pass);
    await page.getByRole("button", { name: "下一步" }).click();
    await expect(page.getByText("新增一個「窩 Nook」行事曆（建議）")).toBeVisible();
    await page.getByRole("button", { name: "連結", exact: true }).click();
    await expect(page.getByText("已連結行事曆")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/· 窩 Nook/)).toBeVisible();
    await expect(page.getByText(/上次同步/)).toBeVisible();

    // the exam is in the calendar
    const dav = new DAVClient({ serverUrl: url!, credentials: { username: user, password: pass }, authMethod: "Basic", defaultAccountType: "caldav" });
    await dav.login();
    const cals = await dav.fetchCalendars();
    const cal = cals.filter((c) => c.displayName === "窩 Nook").pop()!;
    let objs = await dav.fetchCalendarObjects({ calendar: cal });
    const mine = objs.find((o) => String(o.data).includes("線性代數期末"))!;
    expect(mine).toBeTruthy();
    expect(String(mine.data)).toContain("DTSTART:20261228T010000Z");

    // edit it in "the calendar app": renamed and moved an hour; and add a new event there
    await dav.updateCalendarObject({
      calendarObject: {
        ...mine,
        data: String(mine.data)
          .replace("線性代數期末", "線性代數期末（改教室）")
          .replace("DTSTART:20261228T010000Z", "DTSTART:20261228T020000Z")
          .replace(/LAST-MODIFIED:\d+T\d+Z/, "LAST-MODIFIED:20991231T000000Z"),
      },
    });
    await dav.createCalendarObject({
      calendar: cal,
      filename: `outside-${now}.ics`,
      iCalString: [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        `UID:outside-${now}`,
        "DTSTART;VALUE=DATE:20261230",
        "DTEND;VALUE=DATE:20261231",
        "SUMMARY:✓ 整理筆記",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    });

    await page.getByRole("button", { name: "同步行事曆" }).click();
    await expect(page.getByText("行事曆已同步")).toBeVisible({ timeout: 20_000 });

    const server = await sync(page);
    const exam = server.changes.exams.find((e: { name: string }) => e.name.startsWith("線性代數期末"));
    expect(exam.name).toBe("線性代數期末（改教室）");
    expect(exam.at).toBe(at + 3_600_000);
    const task = server.changes.tasks.find((t: { title: string }) => t.title === "整理筆記");
    expect(task).toMatchObject({ day: "2026-12-30" });
    expect(task.completedAt).not.toBeNull();

    // and deleting the exam in Nook takes it off the calendar
    await sync(page, { exams: [{ ...exam, deletedAt: Date.now(), updatedAt: Date.now() }] });
    const done = page.waitForResponse((r) => r.url().endsWith("/api/calendar/sync") && r.request().method() === "POST");
    await page.getByRole("button", { name: "同步行事曆" }).click();
    const res = await (await done).json();
    expect(res.results[0]).toMatchObject({ ok: true, pushed: 1 });
    objs = await dav.fetchCalendarObjects({ calendar: cal });
    expect(objs.some((o) => String(o.data).includes("線性代數期末"))).toBe(false);
  });
});
