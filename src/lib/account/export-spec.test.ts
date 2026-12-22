import { describe, expect, it } from "vitest";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/lib/db/schema";
import { EXCLUDED, SECTIONS, sqlName } from "./export-spec";

const tables = (Object.values(schema) as unknown[]).filter((t) => is(t, PgTable)) as PgTable[];
const columnsOf = (t: PgTable) => getTableConfig(t).columns;
const holdsAPerson = (t: PgTable) => columnsOf(t).some((c) => c.name === "user_id");

describe("download my data: every table that belongs to a person is decided on", () => {
  it("a table with a user_id column is either exported or excluded with a reason", () => {
    const exported = new Set(SECTIONS.map((x) => sqlName(x.table)));
    const undecided = tables
      .filter(holdsAPerson)
      .map(sqlName)
      .filter((n) => !exported.has(n) && !(n in EXCLUDED));
    expect(undecided, `add ${undecided.join(", ")} to SECTIONS or EXCLUDED (with a reason) in src/lib/account/export-spec.ts`).toEqual([]);
  });

  it("the lists do not contradict or go stale", () => {
    const names = new Set(tables.map(sqlName));
    const exported = SECTIONS.map((x) => sqlName(x.table));
    expect(new Set(exported).size).toBe(exported.length);
    expect(new Set(SECTIONS.map((x) => x.key)).size).toBe(SECTIONS.length);
    for (const n of Object.keys(EXCLUDED)) {
      expect(names.has(n), `${n} is excluded but is not a table`).toBe(true);
      expect(exported, `${n} is both exported and excluded`).not.toContain(n);
      expect(EXCLUDED[n].length, `${n} needs a reason`).toBeGreaterThan(20);
      expect(holdsAPerson(tables.find((t) => sqlName(t) === n)!), `${n} is excluded but has no user_id: remove it`).toBe(true);
    }
  });

  it("each section filters on a real column of its table and omits real columns", () => {
    for (const sec of SECTIONS) {
      const props = Object.keys(sec.table);
      expect(props, sqlName(sec.table)).toContain(sec.owner ?? "userId");
      for (const o of sec.omit ?? []) expect(props, `${sqlName(sec.table)}.${o}`).toContain(o);
    }
  });

  it("nothing that looks like a secret is exported", () => {
    const secret = /password|secret|hash|own_key|sealed|^config$|(^|_)token$/i;
    for (const sec of SECTIONS) {
      const omitted = new Set(sec.omit ?? []);
      for (const [prop, col] of Object.entries(sec.table)) {
        if (typeof col !== "object" || !col || !("dataType" in col) || omitted.has(prop)) continue;
        const name = (col as { name: string }).name;
        // a settings object that is cleaned of credential-looking keys before it is written is the one allowed exception
        if (secret.test(name)) expect(sec.clean, `${sqlName(sec.table)}.${name} would be exported as it is`).toBeTypeOf("function");
      }
    }
  });

  it("cleans credential-looking keys from a calendar link's settings", () => {
    const sec = SECTIONS.find((x) => x.key === "calendarLinks")!;
    const out = sec.clean!({ id: "1", config: { url: "https://x", username: "a", password: "sealed", accessToken: "t", calendarId: "c" } });
    expect(out.config).toEqual({ url: "https://x", username: "a", calendarId: "c" });
  });
});
