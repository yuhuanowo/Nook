import "server-only";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { and, asc, eq } from "drizzle-orm";
import { getServerDb } from "@/lib/db/server";
import { userSkills } from "@/lib/db/schema";
import { companionAgents } from "./agents";
import { bytesOf, isBinary, keep, parseSkill, skillForCli, skillSlug } from "./skill-md";
import { cleanPath } from "./workspace";

/*
 * A person's own skills for their companion (Claude Code's skills: a folder with a SKILL.md, and the text files it
 * points to). They upload a SKILL.md or a .zip of the folder; it is checked here, kept in Postgres (user_skills), and
 * written out as a plugin called "mine" next to their workspace when a session starts, so `/<name>` runs it
 * and the companion can pick it by its description, like Nook's own (`nook:*`).
 *
 * The skill steers only its owner's sessions. Its programs run in the sandbox (sandbox.ts), never here, and what its file
 * says about running or allowing things on this server is left out (skill-md.ts). The folder is read-only to the companion.
 */

export const MAX_SKILLS = 30;
const MAX_FILES = 200;
const MAX_BYTES = 8 * 1024 * 1024;
/** the most an upload (a SKILL.md or its zip) may be; the route stops reading past this */
export const MAX_UPLOAD = MAX_BYTES * 2;

export class SkillError extends Error {
  constructor(
    readonly code: "format" | "name" | "size" | "files" | "count" | "notText",
    message: string,
  ) {
    super(message);
  }
}

export interface Skill {
  name: string;
  description: string;
  enabled: boolean;
  files: string[];
  updatedAt: number;
  /** what to type after its name */
  hint?: string;
  /** in the / menu; may be started by the companion itself */
  manual: boolean;
  auto: boolean;
}

export interface SkillUpload {
  name: string;
  description: string;
  files: Record<string, string>;
}

function asSkill(files: Record<string, string>, folder: string): SkillUpload {
  const s = parseSkill(files["SKILL.md"] ?? "", folder);
  if (!s) {
    if (!(files["SKILL.md"] ?? "").replace(/^\uFEFF?---[\s\S]*?\n---/, "").trim()) throw new SkillError("format", "SKILL.md has no instructions.");
    throw new SkillError("name", "The skill needs a name: `name:` at the top of SKILL.md, or a folder around it (letters, digits, dashes).");
  }
  return { name: s.name, description: s.description, files };
}

/**
 * An upload as the skills in it: a SKILL.md (or a command's .md, named by its file), a .zip or .skill of a skill's folder,
 * or of a folder with several (a repository, a plugin): each SKILL.md with everything beside and under it.
 */
export async function readSkillUpload(fileName: string, bytes: Uint8Array): Promise<SkillUpload[]> {
  const stem = (fileName.split(/[\\/]/).pop() ?? "").replace(/\.[^.]+$/, "");
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (bytes.byteLength > (isZip ? MAX_UPLOAD : MAX_BYTES)) throw new SkillError("size", "The skill is too big.");
  if (!isZip) {
    if (/\.(zip|skill)$/i.test(fileName)) throw new SkillError("format", "That zip could not be opened.");
    const text = keep(bytes);
    if (isBinary(text)) throw new SkillError("notText", "SKILL.md must be text (UTF-8).");
    return [asSkill({ "SKILL.md": text }, /^skill$/i.test(stem) ? "" : stem)];
  }
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new SkillError("format", "That zip could not be opened.");
  }
  const entries = Object.values(zip.files).filter((f) => !f.dir && !/(^|\/)(__MACOSX|\.DS_Store|\.git|node_modules)(\/|$)/.test(f.name));
  // the outermost SKILL.md of each folder: one inside another skill's folder is that skill's own file
  const bases = entries
    .filter((f) => /(^|\/)SKILL\.md$/i.test(f.name))
    .map((f) => f.name.slice(0, -"SKILL.md".length))
    .sort((a, b) => a.length - b.length)
    .filter((b, i, all) => !all.slice(0, i).some((outer) => b.startsWith(outer)));
  // a plugin of commands only: each .md in commands/ is one
  const commands = bases.length ? [] : entries.filter((f) => /(^|\/)commands\/[^/]+\.md$/i.test(f.name));
  if (!bases.length && !commands.length) throw new SkillError("format", "No SKILL.md in the zip.");
  if (bases.length + commands.length > MAX_SKILLS) throw new SkillError("count", `Up to ${MAX_SKILLS} skills.`);
  let total = 0;
  const read = async (f: JSZip.JSZipObject) => {
    const raw = await f.async("uint8array");
    total += raw.byteLength;
    if (total > MAX_BYTES * 2) throw new SkillError("size", "The skill is too big.");
    return raw;
  };
  const out: SkillUpload[] = [];
  for (const base of bases) {
    const files: Record<string, string> = {};
    let size = 0;
    for (const f of entries) {
      if (!f.name.startsWith(base)) continue;
      const rel = cleanPath(/^SKILL\.md$/i.test(f.name.slice(base.length)) ? "SKILL.md" : f.name.slice(base.length));
      // settings of someone's own Claude Code beside it aren't part of the skill
      if (!rel) {
        if (/(^|\/)\.claude\//.test(f.name)) continue;
        throw new SkillError("files", `Not a usable path in the zip: ${f.name}`);
      }
      const raw = await read(f);
      size += raw.byteLength;
      if (size > MAX_BYTES) throw new SkillError("size", "The skill is too big.");
      files[rel] = keep(raw);
      if (Object.keys(files).length > MAX_FILES) throw new SkillError("files", `A skill can have up to ${MAX_FILES} files.`);
    }
    out.push(asSkill(files, base.split("/").filter(Boolean).pop() ?? stem));
  }
  for (const f of commands) out.push(asSkill({ "SKILL.md": keep(await read(f)) }, f.name.split("/").pop()!.replace(/\.md$/i, "")));
  return out;
}

export async function listSkills(userId: string): Promise<Skill[]> {
  const rows = await getServerDb().select().from(userSkills).where(eq(userSkills.userId, userId)).orderBy(asc(userSkills.name));
  return rows.map((r) => {
    const md = parseSkill(r.files["SKILL.md"] ?? "", r.name);
    return {
      name: r.name,
      description: r.description,
      enabled: r.enabled,
      files: Object.keys(r.files).sort(),
      updatedAt: r.updatedAt,
      ...(md?.argumentHint ? { hint: md.argumentHint } : {}),
      manual: md?.manual ?? true,
      auto: md?.auto ?? true,
    };
  });
}

export async function getSkillFiles(userId: string, name: string): Promise<Record<string, string> | null> {
  const [r] = await getServerDb()
    .select({ files: userSkills.files })
    .from(userSkills)
    .where(and(eq(userSkills.userId, userId), eq(userSkills.name, name)));
  return r?.files ?? null;
}

/** Add a skill, or replace the one with the same name. */
export async function saveSkill(userId: string, skill: { name: string; description: string; files: Record<string, string> }) {
  const db = getServerDb();
  const have = await listSkills(userId);
  if (!have.some((s) => s.name === skill.name) && have.length >= MAX_SKILLS) throw new SkillError("count", `Up to ${MAX_SKILLS} skills.`);
  const row = { userId, name: skill.name, description: skill.description, files: skill.files, updatedAt: Date.now() };
  await db
    .insert(userSkills)
    .values(row)
    .onConflictDoUpdate({ target: [userSkills.userId, userSkills.name], set: { description: row.description, files: row.files, updatedAt: row.updatedAt } });
  changed(userId);
}

export async function setSkillEnabled(userId: string, name: string, enabled: boolean) {
  await getServerDb()
    .update(userSkills)
    .set({ enabled, updatedAt: Date.now() })
    .where(and(eq(userSkills.userId, userId), eq(userSkills.name, name)));
  changed(userId);
}

export async function deleteSkill(userId: string, name: string) {
  await getServerDb()
    .delete(userSkills)
    .where(and(eq(userSkills.userId, userId), eq(userSkills.name, name)));
  changed(userId);
}

/* ---- what a session sees ---- */

// bumped when someone's skills change, so their open session restarts (it resumes) with the new set
const versions = globalThis as { __nookSkillVersions?: Map<string, number> };
const version = (versions.__nookSkillVersions ??= new Map());
const changed = (userId: string) => version.set(userId, (version.get(userId) ?? 0) + 1);
export const skillsVersion = (userId: string | null) => (userId ? (version.get(userId) ?? 0) : 0);

/** Where a person's skills are written out: next to their workspace, never in it. */
export const skillsPluginDir = (workspace: string) => path.join(/* turbopackIgnore: true */ path.dirname(workspace), "plugin");

/**
 * Write the person's enabled skills out as the "mine" plugin (replacing what was there): their names, and what each is
 * called inside the SDK (`mine:<folder>`); none when they have none.
 */
export async function materializeSkills(userId: string, workspace: string): Promise<{ dir: string; skills: { name: string; ref: string }[] } | null> {
  const dir = skillsPluginDir(workspace);
  await rm(/* turbopackIgnore: true */ dir, { recursive: true, force: true });
  const rows = await getServerDb()
    .select()
    .from(userSkills)
    .where(and(eq(userSkills.userId, userId), eq(userSkills.enabled, true)));
  const agents = Object.keys(companionAgents({ signedIn: true, web: true }));
  const skills: { name: string; ref: string }[] = [];
  for (const r of rows) {
    const md = parseSkill(r.files["SKILL.md"] ?? "", r.name);
    if (!md) continue;
    const slug = skillSlug(r.name);
    skills.push({ name: r.name, ref: `mine:${slug}` });
    for (const [p, kept] of Object.entries(r.files)) {
      const rel = cleanPath(p);
      if (!rel) continue;
      const full = path.join(/* turbopackIgnore: true */ dir, "skills", slug, rel);
      await mkdir(/* turbopackIgnore: true */ path.dirname(full), { recursive: true });
      await writeFile(/* turbopackIgnore: true */ full, rel === "SKILL.md" ? skillForCli({ ...md, name: r.name }, agents) : bytesOf(kept));
    }
  }
  if (!skills.length) return null;
  await mkdir(/* turbopackIgnore: true */ path.join(dir, ".claude-plugin"), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ path.join(dir, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "mine", version: "1.0.0", description: "The student's own skills" }));
  return { dir, skills };
}
