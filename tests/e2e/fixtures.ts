import { test as base } from "@playwright/test";

export * from "@playwright/test";

/*
 * Every spec imports `test` from here, not from @playwright/test (src/lib/e2e-fixtures.test.ts checks).
 *
 * A context a test opens itself (`browser.newContext()`, a second person, a phone) is not closed by Playwright until
 * the worker ends, and its page keeps running: a room with a scene, a clock and live sound. On CI's two cores a few
 * of those left behind by earlier files made every later test slow, then time out. So whatever a test opened is
 * closed when it ends; its own `context` stays for Playwright to close (that keeps its trace and screenshots).
 */
export const test = base.extend<{ closeOpenedContexts: void }>({
  closeOpenedContexts: [
    async ({ browser, context }, use) => {
      const before = new Set([...browser.contexts(), context]);
      await use();
      await Promise.all(
        browser
          .contexts()
          .filter((c) => !before.has(c))
          .map((c) => c.close().catch(() => {})),
      );
    },
    { auto: true },
  ],
});
