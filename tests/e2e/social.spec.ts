import { expect, test, type Browser, type Page } from "./fixtures";
import { openRoom, signUp } from "./helpers";

async function person(browser: Browser, name: string) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await openRoom(page);
  const email = await signUp(page, name);
  await page.reload();
  await openRoom(page);
  return { page, email, close: () => ctx.close() };
}
const panel = (p: Page) => p.locator(".nook-panel");

test.describe("together, with two people", () => {
  test("friends by code, a group by invite, a room with a cheer", { tag: "@smoke" }, async ({ browser }) => {
    const a = await person(browser, "e2e 甲");
    test.skip(!a.email, "needs DATABASE_URL and email sign-in");
    const b = await person(browser, "e2e 乙");

    // friends: B adds A's code, A accepts, both see each other
    await a.page.keyboard.press("r");
    await panel(a.page).getByText("朋友", { exact: true }).click();
    const code = (await panel(a.page).locator("p.font-mono").innerText()).trim();
    await b.page.keyboard.press("r");
    await panel(b.page).getByText("朋友", { exact: true }).click();
    await panel(b.page).getByLabel("朋友的好友碼").fill(code);
    await panel(b.page).getByRole("button", { name: "加好友" }).click();
    await expect(b.page.getByText("已送出邀請")).toBeVisible();
    await a.page.keyboard.press("r");
    await a.page.keyboard.press("r");
    await panel(a.page).getByText("朋友（1）").click();
    await panel(a.page).getByRole("button", { name: "接受" }).click();
    await expect(panel(a.page).getByText("e2e 乙")).toBeVisible();
    await b.page.keyboard.press("r");
    await b.page.keyboard.press("r");
    await panel(b.page).getByText("朋友", { exact: true }).click();
    await expect(panel(b.page).getByText("e2e 甲")).toBeVisible();

    // group: A creates, B joins with the invite code, both see two members
    await panel(a.page).getByText("群組", { exact: true }).click();
    await panel(a.page).getByRole("button", { name: "建立群組" }).click();
    await panel(a.page).getByLabel("群組名稱").fill("e2e 期末衝刺");
    await panel(a.page).getByRole("button", { name: "建立", exact: true }).click();
    const invite = (await panel(a.page).getByTitle("複製邀請碼").innerText()).trim();
    await panel(b.page).getByText("群組", { exact: true }).click();
    await panel(b.page).getByRole("button", { name: "用邀請碼加入" }).click();
    await panel(b.page).getByLabel("群組邀請碼").fill(invite);
    await panel(b.page).getByRole("button", { name: "加入", exact: true }).click();
    await expect(panel(b.page).getByText("e2e 期末衝刺")).toBeVisible();
    await expect(panel(b.page).getByText(/^2 人/)).toBeVisible();

    // room: A opens one, B follows the link, B cheers and A hears about it
    await panel(a.page).getByText("房間", { exact: true }).click();
    await panel(a.page)
      .getByRole("button", { name: /開一間房間/ })
      .click();
    await expect(a.page.getByText(/1 人在房間/).first()).toBeVisible();
    const link = (await panel(a.page).locator("code, .font-mono").filter({ hasText: "/r/" }).first().innerText()).trim();
    await b.page.goto(link.startsWith("http") ? link : `http://${link}`);
    await openRoom(b.page, new URL(b.page.url()).pathname);
    await expect(a.page.getByText(/2 人在房間/).first()).toBeVisible({ timeout: 10_000 });
    // B is a small light in A's scene
    await expect(a.page.locator('[title^="e2e 乙"]')).toBeAttached({ timeout: 10_000 });
    // everyone runs their own timer: B starts a focus, A sees it on B's card, and A's own timer doesn't move
    const bCard = panel(a.page).getByRole("list", { name: "房間裡的人" }).locator("li", { hasText: "e2e 乙" });
    await b.page.keyboard.press("2");
    await b.page.getByRole("toolbar", { name: "計時" }).getByRole("button", { name: "開始" }).click();
    await expect(bCard).toContainText(/專注 還剩 24:\d\d/, { timeout: 10_000 });
    expect(await a.page.evaluate(() => JSON.parse(localStorage.getItem("nook-timer") || "{}").state?.status ?? "idle")).toBe("idle");
    await b.page.getByRole("toolbar", { name: "計時" }).getByRole("button", { name: "暫停" }).click();
    await expect(bCard).toContainText("暫停中", { timeout: 10_000 });

    // the group sees it too (live status for friends and fellow members): B goes on, A looks at the group
    await b.page.getByRole("toolbar", { name: "計時" }).getByRole("button", { name: "繼續" }).click();
    await panel(a.page).getByText("群組", { exact: true }).first().click();
    await a.page.keyboard.press("r"); // close and open: the panel loads afresh
    await a.page.keyboard.press("r");
    await panel(a.page).getByText("群組", { exact: true }).first().click();
    const bInGroup = panel(a.page).locator("li", { hasText: "e2e 乙" });
    await expect(bInGroup).toContainText(/專注 還剩 2\d:\d\d/, { timeout: 15_000 });
    // rankings by today / week / month, and 出席 set by the owner
    await panel(a.page).getByRole("button", { name: "今天", exact: true }).click();
    await panel(a.page).getByRole("button", { name: "出席時間" }).click();
    await panel(a.page).getByLabel("幾點前開始讀算準時").fill("23:59");
    await panel(a.page).getByRole("button", { name: "設定", exact: true }).click();
    await expect(panel(a.page).getByText("出席：23:59 前開始讀 · 今天 0 / 2 人準時")).toBeVisible();
    await expect(bInGroup).toContainText("還沒開始");
    await b.page.keyboard.press("1");
    await b.page.keyboard.press("r");
    await panel(b.page).getByRole("button", { name: "幫大家打氣" }).click();
    await expect(a.page.getByText("e2e 乙 幫大家打氣")).toBeVisible({ timeout: 10_000 });

    await a.close();
    await b.close();
  });
});
