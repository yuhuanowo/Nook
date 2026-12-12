import { eq } from "drizzle-orm";
import { z } from "zod";
import { getServerDb } from "@/lib/db/server";
import { companionPlans } from "@/lib/db/schema";

/** The study plan the companion keeps with you: a goal, a last day, and minutes per subject per day. */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const PlanInput = z.object({
  goal: z.string().min(1).max(200),
  until: day,
  days: z
    .array(
      z.object({
        day,
        items: z
          .array(z.object({ subject: z.string().min(1).max(40), minutes: z.number().int().min(5).max(600), taskIds: z.array(z.string()).max(20).optional() }))
          .min(1)
          .max(8),
      }),
    )
    .min(1)
    .max(60),
});
export type PlanInput = z.infer<typeof PlanInput>;

export interface Plan extends PlanInput {
  progress: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

const key = (d: string, subject: string) => `${d}|${subject}`;

/** Where the plan stands on `today`: what's due today, and what earlier days left undone. */
export function planStatus(plan: Plan, today: string) {
  let planned = 0;
  let done = 0;
  const behind: { day: string; subject: string; missing: number }[] = [];
  for (const d of plan.days) {
    for (const it of d.items) {
      const got = Math.min(it.minutes, plan.progress[key(d.day, it.subject)] ?? 0);
      if (d.day <= today) {
        planned += it.minutes;
        done += got;
      }
      if (d.day < today && got < it.minutes) behind.push({ day: d.day, subject: it.subject, missing: it.minutes - got });
    }
  }
  const todayItems = (plan.days.find((d) => d.day === today)?.items ?? []).map((it) => ({ ...it, done: plan.progress[key(today, it.subject)] ?? 0 }));
  return { goal: plan.goal, until: plan.until, over: plan.until < today, planned, done, today: todayItems, behind: behind.slice(0, 10) };
}

/** Add minutes to a day's subject (from a finished session or the companion). */
export function addProgress(plan: Pick<Plan, "progress">, d: string, subject: string, minutes: number) {
  const k = key(d, subject);
  return { ...plan.progress, [k]: Math.max(0, (plan.progress[k] ?? 0) + minutes) };
}

export async function getPlan(userId: string): Promise<Plan | null> {
  const [row] = await getServerDb().select().from(companionPlans).where(eq(companionPlans.userId, userId));
  return row ? { goal: row.goal, until: row.until, days: row.days, progress: row.progress, createdAt: row.createdAt, updatedAt: row.updatedAt } : null;
}

export async function savePlan(userId: string, input: PlanInput, keepProgress = true) {
  const now = Date.now();
  const old = keepProgress ? await getPlan(userId) : null;
  const days = [...input.days].sort((a, b) => a.day.localeCompare(b.day));
  const progress = old?.progress ?? {};
  await getServerDb()
    .insert(companionPlans)
    .values({ userId, goal: input.goal, until: input.until, days, progress, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: companionPlans.userId, set: { goal: input.goal, until: input.until, days, progress, updatedAt: now } });
}

export async function markProgress(userId: string, d: string, subject: string, minutes: number) {
  const plan = await getPlan(userId);
  if (!plan) return null;
  const progress = addProgress(plan, d, subject, minutes);
  await getServerDb().update(companionPlans).set({ progress, updatedAt: Date.now() }).where(eq(companionPlans.userId, userId));
  return { ...plan, progress };
}

export async function deletePlan(userId: string) {
  await getServerDb().delete(companionPlans).where(eq(companionPlans.userId, userId));
}
