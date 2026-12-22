import { expect, test, type Page } from "./fixtures";
import { openRoom, settled, signUp } from "./helpers";

/* The companion's input box: what is attached stays inside it, and thinking is on until turned off. No model is asked. */

const LONG = "(ppt 6) ch 6 nodal and mesh analysis (2026 11 03) with every example worked out.pptx.pdf";

/** The page's own list of models, so the thinking button doesn't depend on the gateway behind the server. */
async function withModels(page: Page) {
  await page.route("**/api/agent/status", async (route) => {
    const r = await route.fetch();
    const model = { id: "nook-scripted", label: "Qwen4 35B A3B", thinking: true, images: true, structured: false, provider: "qwen" };
    await route.fulfill({ response: r, json: { ...(await r.json()), model: model.id, models: [model, { ...model, id: "other", label: "Other" }] } });
  });
}

const openSheet = async (page: Page) => {
  await page.getByRole("button", { name: "讀書夥伴（A）" }).click();
  const sheet = page.locator("#nook-companion");
  await expect(sheet.getByRole("textbox", { name: "跟夥伴說" })).toBeVisible();
  return sheet;
};

for (const width of [1280, 390])
  test(`a file with a long name stays inside the input box and can be removed (${width}px) @webkit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await withModels(page);
    await openRoom(page);
    const email = await signUp(page, "附檔同學");
    test.skip(!email, "needs DATABASE_URL and email sign-in");
    await page.reload();
    await openRoom(page);
    const sheet = await openSheet(page);
    const chooser = page.waitForEvent("filechooser");
    await sheet.getByRole("button", { name: /^附上檔案/ }).click();
    await (await chooser).setFiles({ name: LONG, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
    const remove = sheet.getByRole("button", { name: `拿掉 ${LONG}` });
    await expect(remove).toBeVisible();
    await settled(page);
    if (process.env.NOOK_SHOTS) await page.screenshot({ path: `${process.env.NOOK_SHOTS}/composer-${width}-${test.info().project.name}.png` });

    const outer = (await sheet.boundingBox())!;
    const right = outer.x + outer.width;
    const chip = (await remove.boundingBox())!;
    expect(chip.x + chip.width).toBeLessThan(right);
    // the send button is at the right edge too, on one row or two
    const send = (await sheet.getByRole("button", { name: "送出" }).boundingBox())!;
    expect(right - (send.x + send.width)).toBeLessThan(50);

    await remove.click();
    await expect(remove).toHaveCount(0);
  });

test("thinking is on by default, also where the old default was stored, and off stays off @webkit", async ({ page }) => {
  await withModels(page);
  await openRoom(page);
  const email = await signUp(page, "思考同學");
  test.skip(!email, "needs DATABASE_URL and email sign-in");
  // what the page stored when off was the default
  await page.evaluate(() => localStorage.setItem("nook.companion.v2", JSON.stringify({ state: { deep: false, model: "" }, version: 0 })));
  await page.reload();
  await openRoom(page);
  let sheet = await openSheet(page);
  const button = (level: string) => sheet.getByRole("button", { name: `思考：${level}` });
  await expect(button("中")).toHaveAttribute("aria-pressed", "true");
  const slider = page.getByRole("slider", { name: "思考強度" });
  await button("中").click();
  await expect(slider).toBeVisible();
  // pressed at its end, then dragged down to off; the panel stays open
  const box = (await page.locator("[data-yunui='step-slider'] .yunui-step").boundingBox())!;
  const x = (i: number) => box.x + 14 + ((box.width - 28) * i) / 4;
  const y = box.y + box.height / 2;
  await page.mouse.click(x(4), y);
  await expect(button("最高")).toBeAttached();
  await settled(page);
  if (process.env.NOOK_SHOTS) await page.screenshot({ path: `${process.env.NOOK_SHOTS}/think-max-${test.info().project.name}.png` });
  await page.mouse.move(x(4), y);
  await page.mouse.down();
  for (const i of [3, 2, 1, 0]) await page.mouse.move(x(i), y, { steps: 4 });
  await page.mouse.up();
  await expect(button("關閉")).toHaveAttribute("aria-pressed", "false");
  // the keys
  await slider.press("ArrowRight");
  await expect(button("低")).toBeAttached();
  await slider.press("Home");
  await expect(button("關閉")).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(slider).toHaveCount(0);
  await expect(button("關閉")).toBeVisible();
  await page.reload();
  await openRoom(page);
  sheet = await openSheet(page);
  await expect(button("關閉")).toBeVisible();
});
