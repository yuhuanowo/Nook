import { createTranslator } from "next-intl";
import { MESSAGES } from "@/i18n/messages";
import type { Lang } from "@/i18n/lang";
import type { Mail } from "./index";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type MailKind = "reset" | "verify";

/** A short message in the person's language: a greeting, one paragraph, one link, one line for "that wasn't me". Text and minimal HTML. */
export function renderMail(kind: MailKind, lang: Lang, o: { to: string; name?: string | null; url: string }): Mail {
  const t = createTranslator({ locale: lang, messages: MESSAGES[lang], namespace: "mail", onError: () => {} }) as unknown as (k: string, v?: Record<string, string>) => string;
  const name = (o.name ?? "").trim() || o.to.split("@")[0];
  const hello = t("greeting", { name });
  const intro = t(`${kind}.intro`);
  const link = t(`${kind}.link`);
  const ignore = t(`${kind}.ignore`);
  const text = `${hello}\n\n${intro}\n\n${link}:\n${o.url}\n\n${ignore}\n`;
  const html =
    `<!doctype html><html lang="${lang}"><body style="font:16px/1.5 system-ui,sans-serif;color:#222;max-width:34em">` +
    `<p>${esc(hello)}</p><p>${esc(intro)}</p><p><a href="${esc(o.url)}">${esc(link)}</a></p>` +
    `<p style="color:#666;font-size:14px">${esc(ignore)}</p></body></html>`;
  return { to: o.to, subject: t(`${kind}.subject`), text, html };
}
