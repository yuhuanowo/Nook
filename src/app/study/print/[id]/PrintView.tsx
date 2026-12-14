"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMounted } from "@/engines/scene/text-hooks";
import { MarkdownRenderer } from "@yuhuanowo/yunui/content";
import "katex/dist/katex.min.css";
import { getItem, showAnswer, type Item, type LibT } from "@/features/library/items";

const L = (i: number) => String.fromCharCode(65 + i);

/** Paper layout (light, serif-free, page breaks between sections); opens the print dialog once it has rendered. */
export function PrintView() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("print");
  const tl = useTranslations("library") as unknown as LibT;
  const format = useFormatter();
  // the loading line is the one thing drawn before the item arrives, so it waits for mount
  const mounted = useMounted();
  const [item, setItem] = useState<Item | null | undefined>(undefined);
  useEffect(() => {
    // paper is light, whatever the room's theme
    const root = document.documentElement;
    const was = { cls: root.className, theme: root.dataset.theme };
    root.classList.remove("dark");
    root.dataset.theme = "light";
    void getItem(id).then((r) => setItem(r?.item ?? null));
    return () => {
      root.className = was.cls;
      if (was.theme) root.dataset.theme = was.theme;
    };
  }, [id]);
  useEffect(() => {
    if (!item) return;
    // let KaTeX and fonts settle first
    const t = setTimeout(() => window.print(), 600);
    return () => clearTimeout(t);
  }, [item]);

  if (item === undefined) return <p className="p-8 text-sm text-neutral-500">{mounted ? t("preparing") : ""}</p>;
  if (item === null) return <p className="p-8 text-sm">{t("notFound")}</p>;
  const qs = item.questions ?? [];
  const date = format.dateTime(new Date(item.updatedAt), { year: "numeric", month: "numeric", day: "numeric" });
  const sources = item.sources.map((s) => (s.page ? t("sourcePage", { name: s.name ?? "", page: s.page }) : (s.name ?? ""))).join(t("joiner"));
  return (
    <main className="mx-auto max-w-[760px] bg-white px-10 py-12 text-neutral-900 print:max-w-none print:px-0 print:py-0">
      <style>{`@page { margin: 18mm 16mm; } html, body { background: #fff !important; } h1,h2,h3 { break-after: avoid; } table, pre, li { break-inside: avoid; }`}</style>
      <header className="mb-6 border-b border-neutral-300 pb-3">
        <h1 className="text-2xl font-semibold">{item.title}</h1>
        <p className="mt-1 text-xs text-neutral-500">{item.sources.length ? t("metaSources", { date, list: sources }) : t("meta", { date })}</p>
      </header>
      {item.kind !== "quiz" ? (
        <MarkdownRenderer blockRemoteImages content={item.body} />
      ) : (
        <>
          {item.body && <MarkdownRenderer blockRemoteImages content={item.body} />}
          <ol className="mt-4 flex list-decimal flex-col gap-5 pl-5">
            {qs.map((q) => (
              <li key={q.id} className="break-inside-avoid">
                <MarkdownRenderer blockRemoteImages content={q.prompt} />
                {q.choices && (
                  <ol className="mt-1 flex flex-col gap-1 pl-1 text-sm">
                    {q.choices.map((c, k) => (
                      <li key={k}>
                        {L(k)}. {c}
                      </li>
                    ))}
                  </ol>
                )}
                {q.type === "truefalse" && <p className="mt-1 text-sm">{t("trueFalse")}</p>}
                {q.type === "short" && <div className="mt-3 h-10 border-b border-dashed border-neutral-400" />}
              </li>
            ))}
          </ol>
          {qs[0]?.answer !== undefined && (
            <section className="mt-10 break-before-page">
              <h2 className="mb-3 text-lg font-semibold">{t("answers")}</h2>
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
                {qs.map((q) => (
                  <li key={q.id}>
                    <span className="font-medium">{showAnswer(q, tl)}</span>
                    {q.explanation ? `　${q.explanation}` : ""}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </main>
  );
}
