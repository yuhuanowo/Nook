import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import * as s from "@/lib/db/schema";

/*
 * "Download my data": which tables go into data.json and which stay out, and why. export-spec.test.ts walks the
 * schema: a table with a user_id column that is in neither list fails the build, so a new table has to be decided on.
 * Columns are named the way the code names them (camelCase). Nothing secret is exported: no password hashes, tokens,
 * sealed keys or sessions.
 */

export interface Section {
  /** the key in data.json */
  key: string;
  table: PgTable;
  /** the column (as the code names it) that holds the person; default userId */
  owner?: string;
  /** columns left out (secrets, or the bytes that go into the zip as files instead) */
  omit?: readonly string[];
  /** a value cleaned before it is written (a settings object with a secret among its keys) */
  clean?: (row: Record<string, unknown>) => Record<string, unknown>;
}

/** keys of a provider's saved settings that are credentials (a CalDAV password is stored sealed, but still isn't handed out) */
const SECRET_KEY = /pass|secret|token|key|auth|credential/i;
const withoutSecrets = (o: unknown) => Object.fromEntries(Object.entries((o as Record<string, unknown>) ?? {}).filter(([k]) => !SECRET_KEY.test(k)));

export const SECTIONS: readonly Section[] = [
  { key: "subjects", table: s.subjects },
  { key: "tasks", table: s.tasks },
  { key: "exams", table: s.exams },
  { key: "focusSessions", table: s.focusSessions },
  { key: "mixPresets", table: s.presets },
  { key: "roomState", table: s.userState },
  { key: "settings", table: s.userSettings },
  { key: "unlocks", table: s.unlocks },
  { key: "profile", table: s.profiles },
  { key: "friendships", table: s.friendships },
  { key: "ownedGroups", table: s.groups, owner: "ownerId" },
  { key: "groupMemberships", table: s.groupMembers },
  { key: "companionMemory", table: s.agentMemory },
  { key: "companionDailyUse", table: s.agentUsage },
  { key: "companionThreads", table: s.companionThreads },
  { key: "companionMessages", table: s.companionMessages },
  { key: "companionEpisodes", table: s.companionEpisodes },
  { key: "companionFollowups", table: s.companionFollowups },
  { key: "companionPlan", table: s.companionPlans },
  { key: "calendarLinks", table: s.calendarLinks, clean: (r) => ({ ...r, config: withoutSecrets(r.config) }) },
  { key: "studyFiles", table: s.studyFiles },
  { key: "studyJobs", table: s.studyJobs },
  { key: "studyItems", table: s.studyItems },
  { key: "quizAttempts", table: s.quizAttempts },
  { key: "mistakes", table: s.studyMistakes },
  { key: "studySchedules", table: s.studySchedules },
  { key: "studyDeliveries", table: s.studyDeliveries },
  { key: "studySources", table: s.studySources },
  { key: "customScenes", table: s.userScenes },
  { key: "aiSettings", table: s.userAiSettings, omit: ["ownKey"] },
  { key: "aiUsage", table: s.aiUsage },
  // the skills' files are in the archive under skills/<name>/, as folders that upload again as they are
  { key: "companionSkills", table: s.userSkills, omit: ["files"] },
];

/** Tables with a user_id column that are not in data.json, each with the reason. */
export const EXCLUDED: Readonly<Record<string, string>> = {
  session: "sign-in sessions: their tokens are credentials, and they describe devices, not the person's data",
  account: "provider links hold the password hash and sealed provider tokens; only the provider names are exported (account.signInMethods)",
  study_chunks: "a search index (text pieces and embeddings) rebuilt from the exported files, notes and sources",
  companion_session_entries: "the Agent SDK's own transcripts of conversations already exported as companionThreads and companionMessages",
  user_workspace_files: "the files themselves are in the archive under workspace/, by their paths (rows are only bytes and a time)",
};

export const sqlName = (t: PgTable): string => getTableConfig(t).name;
