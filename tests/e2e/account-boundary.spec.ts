import { expect, test, type Page } from "@playwright/test";
import type { Server } from "node:http";
import { createServer as netServer } from "node:net";
import { openRoom, signUp, synced, syncMark } from "./helpers";
import { startScriptedModel } from "./scripted-model";

/*
 * Who owns what on a device: signed out everything is here; signed in the account owns it
 * and the device only caches it; sign-out clears it; another person never sees or inherits it.
 * Two accounts in one browser context (one cookie jar, one IndexedDB, one localStorage).
 */

const PORT = 3199;
let model: Server;
const portFree = (port: number) =>
  new Promise<boolean>((resolve) => {
    const s = netServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
test.beforeAll(async () => {
  test.setTimeout(240_000);
  // another suite may hold the port for a while: wait for it rather than fail
  for (let i = 0; i < 60 && !(await portFree(PORT)); i++) await new Promise((r) => setTimeout(r, 3000));
  model = await startScriptedModel(PORT, () => [{ type: "text", text: "你好，我在。" }]);
});
test.afterAll(async () => {
  await new Promise((r) => model?.close(r));
});

type N = {
  __nook: {
    db: {
      createTask: (i: { title: string; day: string | null }) => Promise<unknown>;
      getDb: () => { tasks: { toArray: () => Promise<{ title: string }[]> }; outbox: { count: () => Promise<number> } };
    };
    widgets: { getState: () => { add: (p: string, i: string, s?: string) => string; setData: (k: string, v: unknown) => void; data: Record<string, unknown> } };
    alarms: { getState: () => { addPin: (t: string) => void; pins: { text: string }[] } };
    companion: { chat: { setState: (s: object) => void; getState: () => { threads: { title: string }[] } } };
  };
};

const SECRET = "A的私人資料";

async function seedAsA(page: Page) {
  await page.evaluate(async (secret) => {
    const n = (window as unknown as N).__nook;
    await n.db.createTask({ title: `${secret}任務`, day: null });
    n.alarms.getState().addPin(`${secret}便條`);
    const k = n.widgets.getState().add("desk", "cards", "m");
    n.widgets.getState().setData(k, [{ id: "x", front: `${secret}正面`, back: `${secret}背面` }]);
    n.companion.chat.setState({ model: "nook-scripted", msgs: [], threadId: crypto.randomUUID() });
  }, SECRET);
}

/** everything this tab keeps about a person, as one string */
const everything = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [JSON.stringify({ ...localStorage })];
    const dbs = (await indexedDB.databases?.()) ?? [];
    for (const d of dbs) {
      if (!d.name) continue;
      const req = indexedDB.open(d.name);
      const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
      for (const name of [...db.objectStoreNames]) {
        const q = db.transaction(name).objectStore(name).getAll();
        out.push(JSON.stringify(await new Promise((r) => (q.onsuccess = () => r(q.result)))));
      }
      db.close();
    }
    return out.join("\n");
  });

const signIn = async (page: Page, email: string) => {
  const st = await page.evaluate(
    async (email) => (await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) })).status,
    email,
  );
  expect(st).toBe(200);
  await openRoom(page);
};

const serverHas = (page: Page, text: string) =>
  page.evaluate(async (text) => {
    const sync = await (await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ since: 0, changes: {} }) })).text();
    const state = await (await fetch("/api/state")).text();
    const threads = await (await fetch("/api/agent/threads")).text();
    return [sync, state, threads].some((s) => s.includes(text));
  }, text);

const openAccount = async (page: Page) => {
  await page.getByRole("button", { name: /帳號：/ }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "登出", exact: true })).toBeVisible();
};
async function signOutFromPane(page: Page) {
  await openAccount(page);
  await signOutAndReload(page);
}
/** Signing out wipes the device and then reloads the page: wait for that reload so the next navigation isn't cut short by it. */
async function signOutAndReload(page: Page) {
  const reloaded = page.waitForEvent("load");
  await page.getByRole("dialog").getByRole("button", { name: "登出", exact: true }).click();
  await reloaded;
}

test("A signs out and the room is clean; B sees nothing of A, nor does the server; A comes back to everything", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await openRoom(page);
  const a = await signUp(page, "甲同學");
  test.skip(!a, "needs DATABASE_URL and email sign-in");
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { companion?: unknown } }).__nook?.companion);
  expect(await page.evaluate(() => localStorage.getItem("nook.owner"))).toBeTruthy();
  await seedAsA(page);

  // a companion turn, so the thread exists in the account
  await page.keyboard.press("a");
  const box = page.locator("#nook-companion").getByRole("textbox", { name: "跟夥伴說" });
  await box.fill(`${SECRET}的話`);
  await box.press("Enter");
  await expect(page.locator("#nook-companion").getByText("你好，我在。")).toBeVisible({ timeout: 90_000 });
  await page.keyboard.press("Escape");
  await expect.poll(() => serverHas(page, `${SECRET}正面`), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => serverHas(page, `${SECRET}任務`), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await (await fetch("/api/agent/threads")).json()).threads.length), { timeout: 20_000 }).toBeGreaterThan(0);

  // sign out: nothing of A stays on the device
  await signOutFromPane(page);
  await page.waitForFunction(() => !localStorage.getItem("nook.owner") && !document.querySelector("#nook-companion"));
  await openRoom(page);
  expect(await everything(page)).not.toContain(SECRET);
  expect(await page.evaluate(() => localStorage.getItem("nook.owner"))).toBeNull();
  await expect(page.getByRole("button", { name: /登入，跨裝置同步/ })).toBeVisible();

  // B signs in on the same browser
  const b = await signUp(page, "乙同學");
  await openRoom(page);
  await synced(page); // B's first sync round
  expect(await everything(page)).not.toContain(SECRET);
  expect(await serverHas(page, SECRET)).toBe(false);
  expect(await page.evaluate(() => (window as unknown as N).__nook.companion.chat.getState().threads.length)).toBe(0);
  await page.evaluate(() => (window as unknown as N).__nook.db.createTask({ title: "B的任務", day: null }));
  await expect.poll(() => serverHas(page, "B的任務"), { timeout: 20_000 }).toBe(true);
  await signOutFromPane(page);
  await page.waitForFunction(() => !localStorage.getItem("nook.owner"));
  await openRoom(page);
  expect(await everything(page)).not.toContain("B的任務");

  // A comes back and has everything again
  await signIn(page, a!);
  await expect.poll(() => page.evaluate(async () => (await (window as unknown as N).__nook.db.getDb().tasks.toArray()).map((t) => t.title)), { timeout: 20_000 }).toContain(`${SECRET}任務`);
  await expect.poll(() => page.evaluate(() => (window as unknown as N).__nook.alarms.getState().pins.map((p) => p.text)), { timeout: 20_000 }).toContain(`${SECRET}便條`);
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as N).__nook.widgets.getState().data)), { timeout: 20_000 }).toContain(`${SECRET}正面`);
  await expect.poll(() => page.evaluate(async () => (await (await fetch("/api/agent/threads")).json()).threads.length), { timeout: 20_000 }).toBeGreaterThan(0);
  expect(await page.evaluate(async () => (await (window as unknown as N).__nook.db.getDb().tasks.toArray()).some((t) => t.title === "B的任務"))).toBe(false);
  expect(b).toBeTruthy();
});

test("an expired session keeps the data; another person signing in then does not inherit it", async ({ page, context }) => {
  test.setTimeout(120_000);
  await openRoom(page);
  const a = await signUp(page, "丙同學");
  test.skip(!a, "needs DATABASE_URL and email sign-in");
  await openRoom(page);
  await page.waitForFunction(() => !!(window as unknown as { __nook?: { db?: unknown } }).__nook?.db);
  await seedAsA(page);
  await expect.poll(() => serverHas(page, `${SECRET}任務`), { timeout: 20_000 }).toBe(true);

  await context.clearCookies(); // the session ends; nobody signed out
  await openRoom(page);
  await expect.poll(() => page.evaluate(async () => (await (window as unknown as N).__nook.db.getDb().tasks.toArray()).length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => localStorage.getItem("nook.owner"))).toBeTruthy();

  // the same person again: nothing lost, nothing duplicated
  const mark = await syncMark(page);
  await signIn(page, a!);
  await synced(page, mark);
  expect(await page.evaluate(async (s) => (await (window as unknown as N).__nook.db.getDb().tasks.toArray()).filter((t) => t.title.includes(s)).length, SECRET)).toBe(1);

  await context.clearCookies();
  await openRoom(page);
  await signUp(page, "丁同學");
  await openRoom(page);
  await synced(page);
  expect(await everything(page)).not.toContain(SECRET);
});

test("offline sign-out says how many changes are not saved, and keeps them if you stay", async ({ page, context }) => {
  test.setTimeout(120_000);
  await openRoom(page);
  const a = await signUp(page, "戊同學");
  test.skip(!a, "needs DATABASE_URL and email sign-in");
  await openRoom(page);
  await synced(page);
  await openAccount(page); // the pane is a lazy chunk: load it while there is a network
  await context.setOffline(true);
  await page.evaluate(async () => {
    await (window as unknown as N).__nook.db.createTask({ title: "離線寫的一", day: null });
    await (window as unknown as N).__nook.db.createTask({ title: "離線寫的二", day: null });
  });
  await page.getByRole("dialog").getByRole("button", { name: "登出", exact: true }).click();
  const d = page.getByRole("dialog").last();
  await expect(d.getByText(/有 \d+ 項變更還沒存到你的帳號/)).toBeVisible();
  await d.getByRole("button", { name: "先不要登出" }).click();
  expect(await page.evaluate(async () => (await (window as unknown as N).__nook.db.getDb().tasks.toArray()).length)).toBe(2);
  expect(await page.evaluate(() => localStorage.getItem("nook.owner"))).toBeTruthy();

  // back online: the changes go up first, then it signs out without asking
  await context.setOffline(false);
  await signOutAndReload(page);
  await page.waitForFunction(() => !localStorage.getItem("nook.owner"), undefined, { timeout: 30_000 });
  await openRoom(page);
  expect(await everything(page)).not.toContain("離線寫的");
  await signIn(page, a!);
  await expect
    .poll(() => page.evaluate(async () => (await (window as unknown as N).__nook.db.getDb().tasks.toArray()).map((t) => t.title).sort()), { timeout: 20_000 })
    .toEqual(["離線寫的一", "離線寫的二"]);
});

test("a custom scene that has not gone up is warned about at sign-out, and is there after signing in again", async ({ page }) => {
  test.setTimeout(150_000);
  await openRoom(page);
  const a = await signUp(page, "己同學");
  test.skip(!a, "needs DATABASE_URL and email sign-in");
  await openRoom(page);
  await synced(page);

  // the upload is refused (the pictures themselves stay on this device)
  let blocked = true;
  await page.route("**/api/scenes", (r) => (blocked && r.request().method() === "POST" ? r.abort() : r.continue()));
  const png = Buffer.from(
    await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 360;
      const g = c.getContext("2d")!;
      g.fillStyle = "#b04a7a";
      g.fillRect(0, 0, 640, 360);
      const blob: Blob = await new Promise((r) => c.toBlob((x) => r(x!), "image/png"));
      let s = "";
      for (const b of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(b);
      return btoa(s);
    }),
    "base64",
  );
  await page.evaluate(() => (window as unknown as { __nook: { ui: { getState: () => { openPanel: (p: string) => void } } } }).__nook.ui.getState().openPanel("scenes"));
  await expect(page.getByRole("heading", { name: "我的場景" })).toBeVisible();
  await page.locator("section[aria-labelledby=mine-title] input[type=file]").setInputFiles({ name: "boundary-scene.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("button", { name: "boundary scene", exact: false }).first()).toBeVisible();
  await page.keyboard.press("Escape");

  await openAccount(page);
  await page.getByRole("dialog").getByRole("button", { name: "登出", exact: true }).click();
  const d = page.getByRole("dialog").last();
  await expect(d.getByText(/1 個場景還沒存到你的帳號/)).toBeVisible({ timeout: 30_000 });
  await d.getByRole("button", { name: "先不要登出" }).click();
  expect(await page.evaluate(() => localStorage.getItem("nook.owner"))).toBeTruthy();

  // the upload may go: sign out now sends it first, then wipes
  blocked = false;
  await page.getByRole("dialog").getByRole("button", { name: "登出", exact: true }).click();
  await page.waitForFunction(() => !localStorage.getItem("nook.owner"), undefined, { timeout: 60_000 });
  await openRoom(page);
  expect(await everything(page)).not.toContain("boundary scene");

  await signIn(page, a!);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const req = indexedDB.open("nook-scenes");
          const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
          if (!db.objectStoreNames.contains("meta")) return [];
          const q = db.transaction("meta").objectStore("meta").getAll();
          const all = await new Promise<{ name: string; deleted: boolean }[]>((r) => (q.onsuccess = () => r(q.result)));
          db.close();
          return all.filter((m) => !m.deleted).map((m) => m.name);
        }),
      { timeout: 30_000 },
    )
    .toContain("boundary scene");
});
