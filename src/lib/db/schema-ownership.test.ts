import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "./schema";

/*
 * What is a person's goes with them (docs/data-and-privacy.md, rule 4): every table holding a user_id
 * references the user and is deleted with the account. A new table that forgets this fails here.
 */
describe("a person's rows go when their account goes", () => {
  const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => t instanceof PgTable);

  it("every user_id references the user with ON DELETE CASCADE", () => {
    const wrong: string[] = [];
    for (const t of tables) {
      const c = getTableConfig(t);
      if (!c.columns.some((x) => x.name === "user_id")) continue;
      const fk = c.foreignKeys.find((f) => f.reference().columns.some((x) => x.name === "user_id"));
      if (!fk) wrong.push(`${c.name}: no foreign key on user_id`);
      else if (getTableConfig(fk.reference().foreignTable).name !== "user") wrong.push(`${c.name}: user_id references ${getTableConfig(fk.reference().foreignTable).name}`);
      else if (fk.onDelete !== "cascade") wrong.push(`${c.name}: ON DELETE ${fk.onDelete ?? "no action"}`);
    }
    expect(wrong).toEqual([]);
  });

  it("rows owned through a parent (a file's bytes, a scene's picture) go with the parent", () => {
    const wrong: string[] = [];
    for (const t of tables) {
      const c = getTableConfig(t);
      for (const fk of c.foreignKeys) {
        const parent = getTableConfig(fk.reference().foreignTable).name;
        if (parent !== "user" && fk.onDelete !== "cascade" && fk.onDelete !== "set null") wrong.push(`${c.name} → ${parent}: ON DELETE ${fk.onDelete ?? "no action"}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
