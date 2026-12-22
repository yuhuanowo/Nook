import { studyUser } from "@/app/api/study/_auth";
import { readCappedForm } from "@/lib/http/body";
import { deleteSkill, getSkillFiles, listSkills, MAX_SKILLS, MAX_UPLOAD, readSkillUpload, saveSkill, setSkillEnabled, SkillError } from "@/lib/agent/user-skills";

/** The person's own skills for their companion (Nook's built-in ones aren't listed: they are always there). */
export async function GET(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const name = new URL(req.url).searchParams.get("name");
  // one skill's files, to read what it says
  if (name) {
    const files = await getSkillFiles(user.id, name);
    return files ? Response.json({ files }) : Response.json({ error: "not found" }, { status: 404 });
  }
  return Response.json({ skills: await listSkills(user.id), limit: MAX_SKILLS });
}

/** Add one (multipart: a SKILL.md, or a .zip / .skill of a skill's folder or of several); the same name replaces it. */
export async function POST(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  // read no further than the largest upload accepted (plus the form's own lines), not the whole body first
  const form = await readCappedForm(req, MAX_UPLOAD + 64 * 1024).catch(() => null);
  if (form === "too-big") return Response.json({ error: "size", message: "The skill is too big." }, { status: 413 });
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "file missing" }, { status: 400 });
  try {
    const skills = await readSkillUpload(file.name, new Uint8Array(await file.arrayBuffer()));
    for (const s of skills) await saveSkill(user.id, s);
    return Response.json({ skills: skills.map((s) => ({ name: s.name, description: s.description, files: Object.keys(s.files).sort() })) });
  } catch (e) {
    if (e instanceof SkillError) return Response.json({ error: e.code, message: e.message }, { status: e.code === "size" ? 413 : 400 });
    throw e;
  }
}

/** Turn one on or off: { name, enabled }. */
export async function PATCH(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const body = (await req.json().catch(() => null)) as { name?: unknown; enabled?: unknown } | null;
  if (typeof body?.name !== "string" || typeof body.enabled !== "boolean") return Response.json({ error: "name and enabled" }, { status: 400 });
  await setSkillEnabled(user.id, body.name, body.enabled);
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const name = new URL(req.url).searchParams.get("name");
  if (!name) return Response.json({ error: "name missing" }, { status: 400 });
  await deleteSkill(user.id, name);
  return Response.json({ ok: true });
}
