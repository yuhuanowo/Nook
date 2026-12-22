/**
 * Server schema (Drizzle / Postgres). Mirrors src/lib/db/types.ts for the
 * synced tables. Sync cursor: every synced row carries `server_seq`, drawn
 * from one global sequence (`sync_seq`) and re-drawn on each upsert.
 */
import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, boolean, customType, doublePrecision, index, integer, jsonb, pgSequence, pgTable, primaryKey, real, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/* ------------------------------ Better Auth ------------------------------ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  // Better Auth admin plugin: a role ("user" / "admin"), and a ban the plugin enforces at sign-in
  role: text("role"),
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires"),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    /** admin plugin: set when an admin is signed in as this user */
    impersonatedBy: text("impersonated_by"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ------------------------------- Sync tables ------------------------------ */

export const syncSeq = pgSequence("sync_seq");

const syncCols = () => ({
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  deletedAt: bigint("deleted_at", { mode: "number" }),
  serverSeq: bigint("server_seq", { mode: "number" })
    .notNull()
    .default(sql`nextval('sync_seq')`),
});

export const subjects = pgTable(
  "subjects",
  {
    ...syncCols(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    archived: boolean("archived").notNull().default(false),
    /** minutes a week the student means to give it (0: no goal) */
    weeklyGoalMin: integer("weekly_goal_min").notNull().default(0),
  },
  (t) => [index("subjects_user_seq_idx").on(t.userId, t.serverSeq)],
);

export const tasks = pgTable(
  "tasks",
  {
    ...syncCols(),
    title: text("title").notNull(),
    subjectId: text("subject_id"),
    estimate: integer("estimate").notNull().default(1),
    done: integer("done").notNull().default(0),
    completedAt: bigint("completed_at", { mode: "number" }),
    day: text("day"),
    order: doublePrecision("order").notNull().default(0),
    notes: text("notes").notNull().default(""),
    /** a time block: "HH:MM" on its study day, as long as its estimate; null = not on the timeline */
    planAt: text("plan_at"),
  },
  (t) => [index("tasks_user_seq_idx").on(t.userId, t.serverSeq)],
);

export const exams = pgTable(
  "exams",
  {
    ...syncCols(),
    name: text("name").notNull(),
    subjectId: text("subject_id"),
    at: bigint("at", { mode: "number" }).notNull(),
  },
  (t) => [index("exams_user_seq_idx").on(t.userId, t.serverSeq)],
);

export const focusSessions = pgTable(
  "focus_sessions",
  {
    ...syncCols(),
    phase: text("phase").notNull(),
    startedAt: bigint("started_at", { mode: "number" }).notNull(),
    endedAt: bigint("ended_at", { mode: "number" }).notNull(),
    durationMs: bigint("duration_ms", { mode: "number" }).notNull(),
    // false: a focus stopped midway, or a stopwatch; its minutes count, it is no pomodoro
    pomodoro: boolean("pomodoro").notNull().default(true),
    // added or retimed by hand, not measured by the timer
    manual: boolean("manual").notNull().default(false),
    /** times the page was left during the focus, and for how long (ms) */
    leaves: integer("leaves").notNull().default(0),
    awayMs: integer("away_ms").notNull().default(0),
    /** how it went, by the student's own account: 1 distracted, 2 so-so, 3 focused; null = not said */
    rating: integer("rating"),
    taskId: text("task_id"),
    subjectId: text("subject_id"),
    roomId: text("room_id"),
    note: text("note").notNull().default(""),
  },
  (t) => [index("focus_sessions_user_seq_idx").on(t.userId, t.serverSeq)],
);

export const presets = pgTable(
  "presets",
  {
    ...syncCols(),
    name: text("name").notNull(),
    mix: jsonb("mix").$type<Record<string, number>>().notNull(),
    sceneId: text("scene_id"),
  },
  (t) => [index("presets_user_seq_idx").on(t.userId, t.serverSeq)],
);

/** Public face of an account for friends and groups: never exposes the email. */
export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** short code you give to a friend (no ambiguous characters) */
  friendCode: text("friend_code").notNull().unique(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const friendships = pgTable(
  "friendships",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    friendId: text("friend_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.friendId] })],
);

export const groups = pgTable("groups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  weeklyGoalMinutes: integer("weekly_goal_minutes").notNull().default(0),
  inviteCode: text("invite_code").notNull().unique(),
  /** 出席: a first focus started by this time ("07:30", on the viewer's clock, in the study day) is on time; null = off */
  attendanceBy: text("attendance_by"),
});

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] })],
);

export const unlocks = pgTable(
  "unlocks",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    unlockedAt: bigint("unlocked_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  json: jsonb("json").$type<Record<string, unknown>>().notNull().default({}),
});

/**
 * The room's own state, per account (widgets and their contents, look, alarms and pins,
 * timer settings, music, scene): one JSON value per store, last writer wins by `at`.
 */
export const userState = pgTable(
  "user_state",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    at: bigint("at", { mode: "number" }).notNull(),
    value: jsonb("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

export const agentMemory = pgTable(
  "agent_memory",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
    /** fact (科系、考試日期), preference (25 分番茄、喜歡雨聲) or goal (期中 80 分) */
    kind: text("kind").$type<"fact" | "preference" | "goal">().notNull().default("fact"),
    createdAt: bigint("created_at", { mode: "number" }).notNull().default(0),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/** How many times each person asked the companion on a day (UTC day key), for the daily limit. */
export const agentUsage = pgTable(
  "agent_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
    /** nudges written by the fast model that day: their own, smaller budget */
    nudges: integer("nudges").notNull().default(0),
    /** what that day's turns cost, in millionths of a US dollar (from the SDK's result messages) */
    costMicros: bigint("cost_micros", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/* ------------------------------ Companion agent ------------------------------ */

/** One conversation with the companion; follows the account across devices. */
export const companionThreads = pgTable(
  "companion_threads",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    /** when distillation last covered this thread (null = never) */
    distilledAt: bigint("distilled_at", { mode: "number" }),
    /** the Claude Agent SDK session that carries this conversation (resumed on any device or after a restart) */
    sessionId: text("session_id"),
    /**
     * The SDK reports cost and per-model usage cumulatively for a session (and a resumed one starts
     * from its saved total); the last totals seen are kept here so each turn records only its own share.
     */
    usageTotals: jsonb("usage_totals").$type<{ cost: number; models: Record<string, { in: number; out: number; cost: number }> }>(),
  },
  (t) => [index("companion_threads_user_idx").on(t.userId, t.updatedAt)],
);

/** A message in a thread: the student's, the companion's (with its thinking and steps), a nudge, or a local command. */
export const companionMessages = pgTable(
  "companion_messages",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => companionThreads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant" | "nudge" | "local">().notNull(),
    text: text("text").notNull().default(""),
    /** thinking, steps (with undo), question, stats, model, nudge moment, feedback */
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("companion_messages_thread_idx").on(t.threadId, t.createdAt)],
);

/** What a thread (or one day of a long one) was about, written by distillation; searched by recall. */
export const companionEpisodes = pgTable(
  "companion_episodes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    threadId: text("thread_id").references(() => companionThreads.id, { onDelete: "set null" }),
    day: text("day").notNull(),
    summary: text("summary").notNull(),
    mood: text("mood").notNull().default(""),
    /** the embedding model's vector of the summary, for meaning search in recall */
    embedding: real("embedding").array(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("companion_episodes_user_idx").on(t.userId, t.createdAt), index("companion_episodes_fts").using("gin", sql`to_tsvector('simple', ${t.summary})`)],
);

/** Something the companion said it would come back to ("after this session, ask how chapter 5 went"). */
export const companionFollowups = pgTable(
  "companion_followups",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    threadId: text("thread_id").references(() => companionThreads.id, { onDelete: "set null" }),
    /** epoch ms it is due; null = at the next moment it fits (e.g. the next session end) */
    at: bigint("at", { mode: "number" }),
    why: text("why").notNull(),
    doneAt: bigint("done_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("companion_followups_user_idx").on(t.userId, t.doneAt)],
);

/** The study plan the companion keeps with you (exam prep over days). One active plan per person. */
export const companionPlans = pgTable("companion_plans", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  goal: text("goal").notNull(),
  /** "YYYY-MM-DD" */
  until: text("until").notNull(),
  /** [{ day, items: [{ subject, minutes, taskIds? }] }] */
  days: jsonb("days").$type<{ day: string; items: { subject: string; minutes: number; taskIds?: string[] }[] }[]>().notNull(),
  /** minutes done per "day|subject" */
  progress: jsonb("progress").$type<Record<string, number>>().notNull().default({}),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});

/* ------------------------- Calendar sync (two-way) ------------------------- */

/** A calendar someone connected: Google Calendar, or any CalDAV one (iCloud, Fastmail, Nextcloud…). */
export const calendarLinks = pgTable(
  "calendar_links",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").$type<"google" | "caldav">().notNull(),
    /** shown in the UI: "Google 行事曆 · 窩 Nook", "iCloud · 讀書" */
    label: text("label").notNull(),
    /** provider settings; a CalDAV password is stored encrypted (lib/calendar/secret.ts) */
    config: jsonb("config").$type<Record<string, string>>().notNull(),
    syncExams: boolean("sync_exams").notNull().default(true),
    syncTasks: boolean("sync_tasks").notNull().default(true),
    lastSyncAt: bigint("last_sync_at", { mode: "number" }),
    lastError: text("last_error"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("calendar_links_user_idx").on(t.userId)],
);

/** One synced pair: a Nook row and its calendar event, as they were after the last sync. */
export const calendarItems = pgTable(
  "calendar_items",
  {
    linkId: text("link_id")
      .notNull()
      .references(() => calendarLinks.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"exams" | "tasks">().notNull(),
    localId: text("local_id").notNull(),
    remoteId: text("remote_id").notNull(),
    etag: text("etag").notNull(),
    localVersion: bigint("local_version", { mode: "number" }).notNull(),
    durationMs: bigint("duration_ms", { mode: "number" }),
  },
  (t) => [primaryKey({ columns: [t.linkId, t.kind, t.localId] })],
);

/**
 * The Agent SDK's session transcripts (its SessionStore), so a conversation resumes after a deploy
 * or on another server without a disk volume. One row per transcript entry, in append order.
 */
export const companionSessionEntries = pgTable(
  "companion_session_entries",
  {
    seq: bigint("seq", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectKey: text("project_key").notNull(),
    sessionId: text("session_id").notNull(),
    /** whose conversation this is (null = a signed-out visitor's, swept when stale); deleted with the account */
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    /** "" = the main transcript; "subagents/agent-…" for a subagent's */
    subpath: text("subpath").notNull().default(""),
    uuid: text("uuid"),
    entry: jsonb("entry").notNull(),
    at: bigint("at", { mode: "number" }).notNull(),
  },
  (t) => [
    index("companion_session_entries_key_idx").on(t.projectKey, t.sessionId, t.subpath, t.seq),
    index("companion_session_entries_user_idx").on(t.userId),
    uniqueIndex("companion_session_entries_uuid_idx").on(t.projectKey, t.sessionId, t.subpath, t.uuid),
  ],
);

/* ------------------------------ study materials ------------------------------ */

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** One uploaded file in a subject folder (科目資料夾): PDF, slides, Word, a photo, a recording. */
export const studyFiles = pgTable(
  "study_files",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** the synced subject's id; null = 未分類 */
    subjectId: text("subject_id"),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    kind: text("kind").$type<"pdf" | "slides" | "doc" | "image" | "audio" | "text">().notNull(),
    size: integer("size").notNull(),
    status: text("status").$type<"processing" | "ready" | "failed">().notNull().default("processing"),
    error: text("error"),
    pages: integer("pages").notNull().default(0),
    chars: integer("chars").notNull().default(0),
    /** per page: how its text was read and how sure the reader was */
    pageInfo: jsonb("page_info")
      .$type<{ page: number; method: "text" | "ocr" | "transcript"; engine?: "model" | "local"; model?: string; confidence?: number; chars: number }[]>()
      .notNull()
      .default([]),
    jobId: text("job_id"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [index("study_files_user_idx").on(t.userId, t.subjectId, t.createdAt)],
);

/** The file's bytes, apart from the metadata so listing stays cheap. */
export const studyBlobs = pgTable("study_blobs", {
  fileId: text("file_id")
    .primaryKey()
    .references(() => studyFiles.id, { onDelete: "cascade" }),
  bytes: bytea("bytes").notNull(),
});

/** Searchable pieces: a file's text by page, and (later) notes; embedded when a model is there. */
export const studyChunks = pgTable(
  "study_chunks",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    fileId: text("file_id").references(() => studyFiles.id, { onDelete: "cascade" }),
    /** a note or study pack's text (searchable like the files) */
    itemId: text("item_id").references((): AnyPgColumn => studyItems.id, { onDelete: "cascade" }),
    /** a web page kept as a source (B5) */
    sourceId: text("source_id").references((): AnyPgColumn => studySources.id, { onDelete: "cascade" }),
    subjectId: text("subject_id"),
    page: integer("page").notNull().default(1),
    ord: integer("ord").notNull().default(0),
    text: text("text").notNull(),
    /** the embedding model's vector; cosine is computed in the app (no pgvector needed) */
    embedding: real("embedding").array(),
    embedModel: text("embed_model"),
  },
  (t) => [
    index("study_chunks_file_idx").on(t.fileId, t.page, t.ord),
    index("study_chunks_user_idx").on(t.userId, t.subjectId),
    index("study_chunks_fts").using("gin", sql`to_tsvector('simple', ${t.text})`),
  ],
);

/** Long work the companion does in the background (reading a scan, a review pack): steps and progress. */
export const studyJobs = pgTable(
  "study_jobs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    threadId: text("thread_id"),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    status: text("status").$type<"running" | "done" | "failed" | "cancelled">().notNull().default("running"),
    steps: jsonb("steps").$type<{ label: string; state: "pending" | "running" | "done" | "failed"; detail?: string }[]>().notNull().default([]),
    progress: doublePrecision("progress").notNull().default(0),
    result: jsonb("result").$type<Record<string, unknown>>(),
    error: text("error"),
    /** shown to the student once (a nudge) when it finished */
    seen: boolean("seen").notNull().default(false),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [index("study_jobs_user_idx").on(t.userId, t.createdAt)],
);

/* ------------------------------ what the student keeps ------------------------------ */

export type QuizQuestion = {
  id: string;
  type: "single" | "multi" | "truefalse" | "short";
  prompt: string;
  choices?: string[];
  /** index for single, indexes for multi, boolean for truefalse, the expected text for short */
  answer: number | number[] | boolean | string;
  explanation: string;
  source?: { fileId?: string; name?: string; page?: number };
};

/** Notes, study packs (讀書指南 / 複習包) and quizzes the companion made with the student. */
export const studyItems = pgTable(
  "study_items",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    subjectId: text("subject_id"),
    kind: text("kind").$type<"note" | "pack" | "quiz">().notNull(),
    title: text("title").notNull(),
    /** Markdown (notes and packs; a quiz's intro) */
    body: text("body").notNull().default(""),
    questions: jsonb("questions").$type<QuizQuestion[]>(),
    sources: jsonb("sources").$type<{ fileId?: string; name?: string; page?: number }[]>().notNull().default([]),
    threadId: text("thread_id"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [index("study_items_user_idx").on(t.userId, t.kind, t.createdAt)],
);

/** One try at a quiz: what was answered and how it was graded. */
export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    quizId: text("quiz_id")
      .notNull()
      .references(() => studyItems.id, { onDelete: "cascade" }),
    answers: jsonb("answers").$type<Record<string, unknown>>().notNull(),
    results: jsonb("results").$type<{ id: string; correct: boolean; feedback?: string }[]>().notNull(),
    score: doublePrecision("score").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("quiz_attempts_quiz_idx").on(t.quizId, t.createdAt)],
);

/** 錯題本: every question answered wrong, until it's answered right twice in a row. */
export const studyMistakes = pgTable(
  "study_mistakes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    subjectId: text("subject_id"),
    quizId: text("quiz_id").references(() => studyItems.id, { onDelete: "set null" }),
    question: jsonb("question").$type<QuizQuestion>().notNull(),
    given: text("given").notNull().default(""),
    times: integer("times").notNull().default(1),
    rightStreak: integer("right_streak").notNull().default(0),
    /** spaced repetition: when it's due again, and its Leitner box (0 = just missed) */
    dueAt: bigint("due_at", { mode: "number" }),
    box: integer("box").notNull().default(0),
    resolvedAt: bigint("resolved_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [index("study_mistakes_user_idx").on(t.userId, t.resolvedAt, t.updatedAt)],
);

/* ------------------------------ site settings, own keys, usage ------------------------------ */

/** Settings an admin changes in /admin (env values are only the first defaults). key → JSON value. */
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  updatedBy: text("updated_by"),
});

/** Per person: their own gateway key (BYOK, sealed), and limits an admin set for them. */
export const userAiSettings = pgTable("user_ai_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** sealed with a key derived from BETTER_AUTH_SECRET; never sent to the browser */
  ownKey: text("own_key"),
  ownBase: text("own_base"),
  ownLast4: text("own_last4"),
  /** use their key for the companion (false = Nook's, the key stays saved) */
  useOwn: boolean("use_own").notNull().default(false),
  ownStatus: text("own_status").$type<"ok" | "failed">(),
  ownError: text("own_error"),
  ownCheckedAt: bigint("own_checked_at", { mode: "number" }),
  /** admin overrides; null = the site default */
  limitTurns: integer("limit_turns"),
  limitUsd: doublePrecision("limit_usd"),
  blocked: boolean("blocked").notNull().default(false),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});

/** Every model call the companion makes, with who paid: conversation turns, fast jobs, OCR, embeddings. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    at: bigint("at", { mode: "number" }).notNull(),
    /** "nook" = Nook's gateway key, "own" = the student's key */
    source: text("source").$type<"nook" | "own">().notNull(),
    /** chat · fast (titles, memory, grading) · nudge · ocr · embed · check (capability probes) */
    kind: text("kind").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** null when the provider reports no price (direct gateway calls) */
    costMicros: bigint("cost_micros", { mode: "number" }),
  },
  (t) => [index("ai_usage_day_idx").on(t.day), index("ai_usage_user_idx").on(t.userId, t.day)],
);

/* ---------------------------------- Admin ---------------------------------- */

/** Every action taken in /admin: who, when, what, on what. */
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: text("id").primaryKey(),
    at: bigint("at", { mode: "number" }).notNull(),
    actorId: text("actor_id").notNull(),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    targetLabel: text("target_label"),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
  },
  (t) => [index("admin_audit_at_idx").on(t.at)],
);

/* ------------------------------ scheduled reminders (B4) ------------------------------ */

/**
 * Reminders a student turned on: a daily review at a time they chose, a weekly plan check, and
 * spaced-repetition reminders for mistakes and weak cards. Off unless they turn them on.
 */
export const studySchedules = pgTable(
  "study_schedules",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"daily_review" | "weekly_plan" | "review_due">().notNull(),
    enabled: boolean("enabled").notNull().default(false),
    /** "HH:MM" in their time zone */
    time: text("time").notNull().default("20:00"),
    /** weekly_plan: 0 = Sunday … 6 = Saturday */
    weekday: integer("weekday").notNull().default(0),
    /** their IANA time zone (from the page), so daylight saving is right */
    timeZone: text("time_zone").notNull().default("Asia/Taipei"),
    /** the local day it last ran ("YYYY-MM-DD"), so it runs once */
    lastDay: text("last_day"),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

/** What a reminder said, waiting for the student (shown once as a bubble, kept in the thread). */
export const studyDeliveries = pgTable(
  "study_deliveries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    text: text("text").notNull(),
    /** a one-tap follow-up ("做錯題複習") */
    action: jsonb("action").$type<{ label: string; kind: "mistakes_quiz" | "open_companion" | "open_cards" }>(),
    threadId: text("thread_id"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    seenAt: bigint("seen_at", { mode: "number" }),
  },
  (t) => [index("study_deliveries_user_idx").on(t.userId, t.seenAt, t.createdAt)],
);

/* ------------------------------ research sources (B5) ------------------------------ */

/** A web page the companion read and kept for a subject: cited in answers, searchable like the files. */
export const studySources = pgTable(
  "study_sources",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    subjectId: text("subject_id"),
    url: text("url").notNull(),
    title: text("title").notNull(),
    domain: text("domain").notNull(),
    /** the readable text's first lines, for the list */
    excerpt: text("excerpt").notNull().default(""),
    /** why it was kept ("連鎖律的證明") */
    note: text("note").notNull().default(""),
    chars: integer("chars").notNull().default(0),
    threadId: text("thread_id"),
    fetchedAt: bigint("fetched_at", { mode: "number" }).notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("study_sources_user_idx").on(t.userId, t.subjectId, t.createdAt), uniqueIndex("study_sources_url_idx").on(t.userId, t.url)],
);

/* ------------------------------ custom scenes ------------------------------ */

/**
 * A scene the person made from their own picture or video. Metadata only (so listing is cheap);
 * deleting is soft: the row stays as a tombstone (and its blob goes) so the delete reaches other devices.
 */
export const userScenes = pgTable(
  "user_scenes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").$type<"image" | "video">().notNull(),
    /** the type sniffed from the bytes, never the one the client claimed */
    mime: text("mime").notNull(),
    thumbMime: text("thumb_mime").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    /** bytes of the file; counts toward the person's quota with the thumbnail */
    size: integer("size").notNull(),
    thumbSize: integer("thumb_size").notNull(),
    animated: boolean("animated").notNull().default(false),
    /** the picture's own light colour and overall brightness, read once on the device */
    light: text("light").notNull(),
    brightness: real("brightness").notNull(),
    focusX: real("focus_x").notNull().default(0.5),
    focusY: real("focus_y").notNull().default(0.5),
    pixelated: boolean("pixelated").notNull().default(false),
    dim: real("dim").notNull().default(0),
    deleted: boolean("deleted").notNull().default(false),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [index("user_scenes_user_idx").on(t.userId, t.createdAt)],
);

/** The scene's bytes and its thumbnail, apart from the metadata. */
export const userSceneBlobs = pgTable("user_scene_blobs", {
  sceneId: text("scene_id")
    .primaryKey()
    .references(() => userScenes.id, { onDelete: "cascade" }),
  bytes: bytea("bytes").notNull(),
  thumb: bytea("thumb").notNull(),
});

/* ------------------------------ site scenes (scene packs) ------------------------------ */

/** An animated scene the site's admin imported from a pack (not part of the repository). One row per scene id. */
export const siteScenes = pgTable("site_scenes", {
  id: text("id").primaryKey(),
  /** the validated definition, with files as paths inside the pack */
  definition: jsonb("definition").$type<Record<string, unknown>>().notNull(),
  packName: text("pack_name").notNull(),
  /** the order in the Scenes panel */
  position: integer("position").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  /** bytes of all its files */
  size: integer("size").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});

/** A scene's picture files. The hash of the bytes is their public address, so a file never changes under its URL. */
export const siteSceneFiles = pgTable(
  "site_scene_files",
  {
    sceneId: text("scene_id")
      .notNull()
      .references(() => siteScenes.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    hash: text("hash").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    bytes: bytea("bytes").notNull(),
  },
  (t) => [primaryKey({ columns: [t.sceneId, t.path] }), index("site_scene_files_hash_idx").on(t.hash)],
);

/* ------------------------------ the companion's workspace ------------------------------ */

/**
 * The files in a person's companion workspace (what they attached, what the companion wrote: handouts, slides,
 * spreadsheets). The companion works on a copy on the server's disk; this is the copy that lasts (a deploy wipes
 * the disk). Paths are relative ("講義/第三章.docx"), never under .claude/.
 */
export const userWorkspaceFiles = pgTable(
  "user_workspace_files",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    bytes: bytea("bytes").notNull(),
    size: integer("size").notNull(),
    mime: text("mime").notNull().default("application/octet-stream"),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.path] })],
);

/* ------------------------------ the companion's skills (the person's own) ------------------------------ */

/**
 * Skills a person gave their companion (a SKILL.md, and the text files it refers to), on top of Nook's own. Written
 * out as a plugin ("mine") when their session starts; `/<name>` runs one. `files` maps a path inside the
 * skill's folder to its text; SKILL.md is always there.
 */
export const userSkills = pgTable(
  "user_skills",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    files: jsonb("files").$type<Record<string, string>>().notNull(),
    enabled: boolean("enabled").notNull().default(true),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.name] })],
);
