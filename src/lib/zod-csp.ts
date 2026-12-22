import { z } from "zod";

/*
 * Zod 4 checks once whether it may compile validators with Function(""). The page's content security policy forbids
 * that (no 'unsafe-eval'), so the check is blocked and reported as a violation on every visit, although Zod then
 * falls back on its own. Saying up front that there is no JIT skips the check. Imported first by Providers, before
 * any schema runs in the browser.
 */
z.config({ jitless: true });
