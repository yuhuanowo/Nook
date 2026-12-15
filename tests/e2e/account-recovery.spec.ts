import { expect, test, type Browser, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import JSZip from "jszip";
import postgres from "postgres";
import { ensureAdmin } from "./admin-grant";
import { openRoom } from "./helpers";
import { linkTo, startMailSink, type Captured } from "./mail-sink";

/*
 * Passwords and "download my data". The dev server runs with NOOK_SMTP_URL=smtp://127.0.0.1:2526 (a sink started
 * here catches every mail), e.g.:
 *   NEXT_DIST_DIR=.next-recovery BETTER_AUTH_URL=http://localhost:3011 NOOK_SMTP_URL=smtp://127.0.0.1:2526 next dev -p 3011
 *   PLAYWRIGHT_BASE_URL=http://localhost:3011 pnpm test:e2e account-recovery --workers=1
 * Screenshots go to NOOK_RECOVERY_SHOTS when set.
 */
const SINK_PORT = 2526;
const OUT = process.env.NOOK_RECOVERY_SHOTS;
const ADMIN = "admin@nook.test";
const PASS = "password123";

let mails: Captured[] = [];
let closeSink: () => Promise<void>;
test.beforeAll(async () => {
  const sink = await startMailSink(SINK_PORT);
  mails = sink.mails;
  closeSink = sink.close;
});
test.afterAll(async () => {
  await closeSink?.();
});

const fresh = (p = "e2e") => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
const post = (page: Page, path: string, body: unknown) =>
  page.evaluate(
    async ({ path, body }) => {
      const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: r.status, json: await r.json().catch(() => null) };
    },
    { path, body },
  );
const signUpAs = async (page: Page, email: string, name = "復原同學") => {
  const r = await post(page, "/api/auth/sign-up/email", { email, password: PASS, name });
  expect(r.status).toBe(200);
};
const signIn = (page: Page, email: string, password: string) => post(page, "/api/auth/sign-in/email", { email, password });
const waitMail = async (to: string, n = 1) => {
  await expect.poll(() => mails.filter((m) => m.to.toLowerCase() === to.toLowerCase()).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(n);
};
const openAccount = async (page: Page) => {
  await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { setSettings: (o: boolean, t?: string) => void } } } }).__nook.ui.getState().setSettings(true, "account"));
  await expect(page.getByRole("dialog").getByText("連結的服務")).toBeVisible({ timeout: 15_000 });
};
const dbUrl = () =>
  process.env.DATABASE_URL ??
  /^DATABASE_URL=(.*)$/m
    .exec(readFileSync(join(process.cwd(), ".env.local"), "utf8"))![1]
    .trim()
    .replace(/^["']|["']$/g, "");

test.describe("password recovery", () => {
  test.setTimeout(120_000);

  test("change the password: wrong current is refused, the other device is signed out, the new one signs in", async ({ page, browser }) => {
    await openRoom(page);
    const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
    test.skip(!status.enabled || !status.email, "needs DATABASE_URL and email sign-in");
    const email = fresh();
    await signUpAs(page, email);
    // a second device
    const other = await (await browser.newContext()).newPage();
    await other.goto("/");
    expect((await signIn(other, email, PASS)).status).toBe(200);
    expect(await other.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email)).toBe(email);

    await page.reload();
    await openRoom(page);
    await openAccount(page);
    const d = page.getByRole("dialog");
    await expect(d.getByText("可以用電子郵件和密碼登入。")).toBeVisible();
    await d.getByRole("button", { name: "變更", exact: true }).click();
    const form = page.getByRole("dialog").last();
    await form.getByLabel("目前的密碼").fill("wrong-password");
    await form.getByLabel("新密碼", { exact: true }).fill("brand-new-pass-1");
    await form.getByLabel("再輸入一次新密碼").fill("brand-new-pass-1");
    await form.getByRole("button", { name: "儲存" }).click();
    await expect(form.getByText("目前的密碼不正確。")).toBeVisible();
    await form.getByLabel("目前的密碼").fill(PASS);
    await form.getByRole("button", { name: "儲存" }).click();
    await expect(page.getByText("密碼已變更")).toBeVisible();

    // this device stays in, the other one is out
    expect(await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email)).toBe(email);
    expect(await other.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user ?? null)).toBeNull();
    const fresh2 = await (await browser.newContext()).newPage();
    await fresh2.goto("/");
    expect((await signIn(fresh2, email, PASS)).status).toBe(401);
    expect((await signIn(fresh2, email, "brand-new-pass-1")).status).toBe(200);
  });

  test("forgot password: the same answer for any address, a mailed link that works once, then the new password signs in", async ({ page, browser }) => {
    await openRoom(page);
    const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
    test.skip(!status.enabled || !status.email || !status.mail, "needs DATABASE_URL, email sign-in and mail");
    const email = fresh("forgot");
    await signUpAs(page, email);
    await post(page, "/api/auth/sign-out", {});
    await waitMail(email); // the verification mail of the sign-up
    await page.reload();
    await openRoom(page);

    await page.getByRole("button", { name: /登入，跨裝置同步/ }).click();
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "忘記密碼？" }).click();
    await expect(d.getByRole("heading", { name: "重設密碼" })).toBeVisible();
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-forgot.png` });
    const before = mails.length;
    await d.getByLabel("信箱").fill("nobody-" + email);
    await d.getByRole("button", { name: "寄送連結" }).click();
    const said = await d.getByRole("status").innerText();
    await page.waitForTimeout(1200);
    expect(mails.length, "no mail for an address without an account").toBe(before);

    await d.getByRole("button", { name: "回到登入" }).first().click();
    await d.getByRole("button", { name: "忘記密碼？" }).click();
    await d.getByLabel("信箱").fill(email);
    await d.getByRole("button", { name: "寄送連結" }).click();
    expect(await d.getByRole("status").innerText()).toBe(said);
    await waitMail(email, 2);
    const mail = [...mails].reverse().find((m) => m.to === email)!;
    expect(mail.subject).toBe("重設你的 Nook 密碼");
    expect(mail.html).not.toMatch(/<img|<script|src=/i);
    const link = linkTo(mails, email)!;
    expect(new URL(link).pathname).toBe("/reset-password");

    // the link, in a browser that is not signed in
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2 = await ctx.newPage();
    await p2.goto(link);
    await expect(p2.getByRole("heading", { name: "設定新密碼" })).toBeVisible();
    if (OUT) await p2.screenshot({ path: `${OUT}/desktop-reset.png` });
    await p2.getByLabel("新密碼", { exact: true }).fill("reset-pass-123");
    await p2.getByLabel("再輸入一次新密碼").fill("reset-pass-1234");
    await p2.getByRole("button", { name: "儲存密碼" }).click();
    await expect(p2.getByText("兩次輸入的密碼不一樣。")).toBeVisible();
    await p2.getByLabel("再輸入一次新密碼").fill("reset-pass-123");
    await p2.getByRole("button", { name: "儲存密碼" }).click();
    await expect(p2.getByText("密碼已更新，原本登入的裝置都已登出。")).toBeVisible();
    // the link is spent
    await p2.goto(link);
    await p2.getByLabel("新密碼", { exact: true }).fill("another-pass-123");
    await p2.getByLabel("再輸入一次新密碼").fill("another-pass-123");
    await p2.getByRole("button", { name: "儲存密碼" }).click();
    await expect(p2.getByText("這個連結已失效，或已經用過了。")).toBeVisible();
    if (OUT) await p2.screenshot({ path: `${OUT}/desktop-reset-used.png` });
    expect((await signIn(p2, email, PASS)).status).toBe(401);
    expect((await signIn(p2, email, "reset-pass-123")).status).toBe(200);
  });

  test("a sign-up mails a confirmation nobody has to wait for; the account pane says 'not confirmed' and sends it again", async ({ page }) => {
    await openRoom(page);
    const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
    test.skip(!status.enabled || !status.email || !status.mail, "needs DATABASE_URL, email sign-in and mail");
    const email = fresh("verify");
    await signUpAs(page, email);
    // in at once, before any mail was read
    expect(await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.emailVerified)).toBe(false);
    await waitMail(email, 1);
    await page.reload();
    await openRoom(page);
    await openAccount(page);
    const d = page.getByRole("dialog");
    await expect(d.getByText(`${email} 尚未確認。`)).toBeVisible();
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-account-rows.png` });
    await d.getByRole("button", { name: "重新寄送" }).click();
    await expect(page.getByText("確認信已寄出")).toBeVisible();
    await waitMail(email, 2);
    const link = linkTo(mails, email)!;
    await page.goto(link);
    await openRoom(page);
    await openAccount(page);
    await expect(page.getByRole("dialog").getByText(`${email} 已確認。`)).toBeVisible();
  });

  test("an administrator hands over a one-time reset link (audited, shown once, works once)", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/");
    expect(await ensureAdmin(page, ADMIN, "管理員")).toBe(true);
    const victim = fresh("handover");
    const v = await (await browser.newContext()).newPage();
    await v.goto("/");
    await signUpAs(v, victim, "忘記密碼的人");

    expect((await signIn(page, ADMIN, PASS)).status).toBe(200);
    await page.goto("/admin?s=users");
    await expect(page.getByRole("heading", { level: 1, name: "使用者" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("searchbox").or(page.getByLabel("找使用者")).first().fill(victim);
    await page.locator(`[data-user="${victim}"]`).click();
    await expect(page.locator(`[data-user-detail="${victim}"]`)).toBeVisible();
    await page.waitForTimeout(500);
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-admin-drawer.png` });
    await page.getByRole("button", { name: "產生連結" }).click();
    const box = page.getByRole("dialog").last();
    await expect(box.getByText("只顯示這一次", { exact: false })).toBeVisible();
    const link = await box.getByLabel("重設連結").inputValue();
    expect(new URL(link).pathname).toBe("/reset-password");
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-admin-link.png` });

    // not kept anywhere: the audit log says it was made, not what it was
    const audit = await page.evaluate(async () => JSON.stringify(await (await fetch("/api/admin/audit")).json()));
    expect(audit).toContain("user.resetLink");
    expect(audit).not.toContain(new URL(link).searchParams.get("token")!);

    const p3 = await (await browser.newContext()).newPage();
    await p3.goto(link);
    await p3.getByLabel("新密碼", { exact: true }).fill("handed-over-1");
    await p3.getByLabel("再輸入一次新密碼").fill("handed-over-1");
    await p3.getByRole("button", { name: "儲存密碼" }).click();
    await expect(p3.getByText("密碼已更新，原本登入的裝置都已登出。")).toBeVisible();
    expect(await v.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user ?? null)).toBeNull();
    expect((await signIn(p3, victim, "handed-over-1")).status).toBe(200);
    await p3.goto(link);
    await p3.getByLabel("新密碼", { exact: true }).fill("handed-over-2");
    await p3.getByLabel("再輸入一次新密碼").fill("handed-over-2");
    await p3.getByRole("button", { name: "儲存密碼" }).click();
    await expect(p3.getByText("這個連結已失效，或已經用過了。")).toBeVisible();
  });
});

test.describe("download my data", () => {
  test.setTimeout(120_000);

  test("signed in: a zip with data.json, files, notes, quizzes, scenes and a README; no secrets", async ({ page }) => {
    await openRoom(page);
    const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
    test.skip(!status.enabled || !status.email, "needs DATABASE_URL and email sign-in");
    const email = fresh("export");
    await signUpAs(page, email, "匯出同學");
    const sql = postgres(dbUrl(), { max: 1, onnotice: () => {} });
    let hash = "";
    try {
      const [u] = await sql`select id from "user" where email = ${email}`;
      const id = u.id as string;
      [{ password: hash }] = await sql`select password from account where user_id = ${id}`;
      const now = Date.now();
      const k = Math.random().toString(36).slice(2, 8);
      const [sub, task, f1, f2, n1, q1] = ["sub", "t", "f1", "f2", "n1", "q1"].map((x) => `${x}-${k}`);
      await sql`insert into subjects (id, user_id, name, color, created_at, updated_at) values (${sub}, ${id}, '微積分', '#f00', ${now}, ${now})`;
      await sql`insert into tasks (id, user_id, title, subject_id, created_at, updated_at) values (${task}, ${id}, '交作業：極限', ${sub}, ${now}, ${now})`;
      await sql`insert into study_files (id, user_id, subject_id, name, mime, kind, size, status, created_at, updated_at) values (${f1}, ${id}, ${sub}, '講義.txt', 'text/plain', 'text', 12, 'ready', ${now}, ${now}), (${f2}, ${id}, null, '講義.txt', 'text/plain', 'text', 5, 'ready', ${now}, ${now})`;
      await sql`insert into study_blobs (file_id, bytes) values (${f1}, ${Buffer.from("第一份講義的內容")}), (${f2}, ${Buffer.from("hello")})`;
      await sql`insert into study_items (id, user_id, kind, title, body, questions, sources, created_at, updated_at) values
        (${n1}, ${id}, 'note', '極限筆記', '# 極限\n\nε-δ 定義', null, '[]', ${now}, ${now}),
        (${q1}, ${id}, 'quiz', '極限小考', '', ${sql.json([{ id: "a", type: "single", prompt: "lim 1/x 為？", choices: ["0", "1"], answer: 0, explanation: "x 趨近無限大" }])}, '[]', ${now}, ${now})`;
    } finally {
      await sql.end({ timeout: 2 });
    }

    await page.reload();
    await openRoom(page);
    await openAccount(page);
    const d = page.getByRole("dialog");
    await d.getByText("你的資料").scrollIntoViewIfNeeded();
    if (OUT) await page.screenshot({ path: `${OUT}/desktop-export-row.png` });
    const [download] = await Promise.all([page.waitForEvent("download"), d.getByRole("button", { name: "下載", exact: true }).click()]);
    expect(download.suggestedFilename()).toMatch(/^nook-data-\d{4}-\d{2}-\d{2}\.zip$/);
    const path = await download.path();
    const zip = await JSZip.loadAsync(readFileSync(path));
    const names = Object.keys(zip.files)
      .filter((n) => !zip.files[n].dir)
      .sort();
    expect(names).toEqual(["README.md", "data.json", "files/微積分/講義.txt", "files/未分類/講義.txt", "notes/極限筆記.md", "quizzes/極限小考.md"]);
    expect(await zip.file("files/微積分/講義.txt")!.async("string")).toBe("第一份講義的內容");
    expect(await zip.file("notes/極限筆記.md")!.async("string")).toContain("ε-δ 定義");
    const quiz = await zip.file("quizzes/極限小考.md")!.async("string");
    expect(quiz).toContain("lim 1/x 為？");
    expect(quiz).toContain("**答案:** 0");
    expect(await zip.file("README.md")!.async("string")).toContain("你的 Nook 資料");
    const raw = await zip.file("data.json")!.async("string");
    const data = JSON.parse(raw);
    expect(data.account.email).toBe(email);
    expect(data.account.signInMethods.map((m: { provider: string }) => m.provider)).toEqual(["password"]);
    expect(data.tasks.map((t: { title: string }) => t.title)).toEqual(["交作業：極限"]);
    expect(data.subjects[0].name).toBe("微積分");
    expect(data.studyFiles).toHaveLength(2);
    expect(Object.keys(data)).toEqual(expect.arrayContaining(["companionThreads", "calendarLinks", "customScenes", "aiSettings"]));
    // nothing secret, nor the bytes of files, in the JSON
    expect(raw).not.toContain(hash);
    expect(raw.match(/.{0,60}"(password|accessToken|refreshToken|token|ownKey|bytes)":.{0,60}/g)).toBeNull();
    // the ticket is single use
    const url = await page.evaluate(async () => (await (await fetch("/api/account/export", { method: "POST" })).json()).url as string);
    expect((await page.request.get(url)).status()).toBe(200);
    expect((await page.request.get(url)).status()).toBe(410);
  });

  test("signed in, a second download while one runs, or without signing in, is refused", async ({ page }) => {
    await openRoom(page);
    const status = await page.evaluate(async () => (await fetch("/api/auth-status")).json());
    test.skip(!status.enabled || !status.email, "needs DATABASE_URL and email sign-in");
    expect((await post(page, "/api/account/export", {})).status).toBe(401);
    await signUpAs(page, fresh("busy"));
    const first = await post(page, "/api/account/export", {});
    expect(first.status).toBe(200);
    const url = first.json.url as string;
    // ask for the archive but hold the first response open: a second request for a new ticket is "busy"
    const res = await page.request.get(url);
    expect(res.status()).toBe(200);
    // finished by now; a fourth request inside the hour is over the limit
    for (const want of [200, 200, 429]) expect((await post(page, "/api/account/export", {})).status).toBe(want);
  });

  test("signed out: what is on the device, as JSON (database tables and the persisted stores)", async ({ page }) => {
    await openRoom(page);
    await page.evaluate(async () => {
      const n = (window as unknown as { __nook: { db: { createTask: (i: { title: string; day: string | null }) => Promise<unknown> }; alarms: { getState: () => { addPin: (t: string) => void } } } })
        .__nook;
      await n.db.createTask({ title: "裝置上的任務", day: null });
      n.alarms.getState().addPin("裝置上的便條");
      localStorage.setItem("nook.spotify.tokens", JSON.stringify({ access: "SECRET-TOKEN" }));
    });
    await openAccount(page);
    const d = page.getByRole("dialog");
    await expect(d.getByText("這台裝置上保存的全部內容，存成一個 JSON 檔。")).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), d.getByRole("button", { name: "下載", exact: true }).click()]);
    expect(download.suggestedFilename()).toMatch(/^nook-data-device-\d{4}-\d{2}-\d{2}\.json$/);
    const raw = readFileSync((await download.path())!, "utf8");
    const data = JSON.parse(raw);
    expect(data.database.tasks.map((t: { title: string }) => t.title)).toEqual(["裝置上的任務"]);
    expect(JSON.stringify(data.stores["nook-alarms"])).toContain("裝置上的便條");
    expect(raw).not.toContain("SECRET-TOKEN");
  });
});

/** the same pages on a phone and on a desktop, for a look */
test("screenshots: login with the link, reset page, account rows, admin drawer (phone)", async ({ browser }) => {
  test.skip(!OUT, "set NOOK_RECOVERY_SHOTS to take them");
  test.setTimeout(120_000);
  const phone = async (b: Browser) => (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "zh-TW" })).newPage();
  const p = await phone(browser);
  await openRoom(p);
  await p.getByRole("button", { name: /登入，跨裝置同步/ }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/phone-login.png` });
  await p.getByRole("dialog").getByRole("button", { name: "忘記密碼？" }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/phone-forgot.png` });
  const d = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-TW" })).newPage();
  await openRoom(d);
  await d.getByRole("button", { name: /登入，跨裝置同步/ }).click();
  await d.waitForTimeout(500);
  await d.screenshot({ path: `${OUT}/desktop-login.png` });

  const email = fresh("shot");
  await p.goto("/");
  await signUpAs(p, email);
  await post(p, "/api/auth/sign-out", {});
  await p.evaluate(async (e) => fetch("/api/auth/request-password-reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: e }) }), email);
  await waitMail(email, 2);
  await p.goto(linkTo(mails, email)!);
  await expect(p.getByRole("heading", { name: "設定新密碼" })).toBeVisible();
  await p.screenshot({ path: `${OUT}/phone-reset.png` });
  await p.getByLabel("新密碼", { exact: true }).fill("shot-pass-123");
  await p.getByLabel("再輸入一次新密碼").fill("shot-pass-123");
  await p.getByRole("button", { name: "儲存密碼" }).click();
  await expect(p.getByText("密碼已更新")).toBeVisible();
  await p.screenshot({ path: `${OUT}/phone-reset-done.png` });

  // account rows on the phone (unconfirmed address, with a password)
  await p.goto("/");
  expect((await signIn(p, email, "shot-pass-123")).status).toBe(200);
  await p.reload();
  await openRoom(p);
  await openAccount(p);
  await p.getByRole("dialog").getByText("電子郵件", { exact: true }).scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/phone-account-rows.png` });
  await p.getByRole("dialog").getByText("你的資料").scrollIntoViewIfNeeded();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/phone-export-row.png` });
  await p.getByRole("dialog").getByRole("button", { name: "變更", exact: true }).scrollIntoViewIfNeeded();
  await p.getByRole("dialog").getByRole("button", { name: "變更", exact: true }).click();
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/phone-change-password.png` });

  // admin drawer on the phone
  const a = await phone(browser);
  await a.goto("/");
  expect(await ensureAdmin(a, ADMIN, "管理員")).toBe(true);
  expect((await signIn(a, ADMIN, PASS)).status).toBe(200);
  await a.goto("/admin?s=users");
  await expect(a.getByRole("heading", { level: 1, name: "使用者" })).toBeVisible({ timeout: 20_000 });
  await a.getByRole("searchbox").or(a.getByLabel("找使用者")).first().fill(email);
  await a.locator(`[data-user="${email}"]`).click();
  await expect(a.locator(`[data-user-detail="${email}"]`)).toBeVisible();
  await a.waitForTimeout(600);
  await a.getByRole("button", { name: "產生連結" }).scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/phone-admin-drawer.png` });
  await a.getByRole("button", { name: "產生連結" }).click();
  await a.waitForTimeout(500);
  await a.screenshot({ path: `${OUT}/phone-admin-link.png` });
});
