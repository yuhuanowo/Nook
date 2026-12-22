import { studyUser } from "../../../_auth";
import { getItem, toMarkdown } from "@/lib/study/items";
import { requestLang } from "@/i18n/server";
import { subjectNames } from "@/lib/study/library";

/** Download as Markdown (?format=md). PDF is the print page (/study/print/[id]) through the browser's print. */
export async function GET(req: Request, { params }: RouteContext<"/api/study/items/[id]/export">) {
  const user = await studyUser();
  if (user instanceof Response) return user;
  const it = await getItem(user.id, (await params).id);
  if (!it) return new Response("not found", { status: 404 });
  const subject = it.subjectId ? (await subjectNames(user.id)).get(it.subjectId) : undefined;
  const name = `${it.title.replace(/[\\/:*?"<>|]/g, " ").trim() || "nook"}.md`;
  return new Response(toMarkdown(it, subject, await requestLang(req)), {
    headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store" },
  });
}
