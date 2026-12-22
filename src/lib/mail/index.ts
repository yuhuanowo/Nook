/*
 * Optional outgoing mail (password reset, address verification, sign-up confirmation). Two ways to send:
 *   - Resend (RESEND_API_KEY): its HTTP API; the sender (NOOK_MAIL_FROM) must be on a domain verified there.
 *   - SMTP (NOOK_SMTP_URL): smtp://user:pass@host:587, or smtps:// for implicit TLS.
 * Resend is used when both are set. NOOK_MAIL_FROM is the sender for either.
 * Without either nothing is sent: in development the message is printed to the server log so a flow can be
 * tried end to end; in production it is dropped and never logged (the text holds a sign-in link).
 */

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type MailProvider = "resend" | "smtp";

/** How this deployment sends mail, or null. Read per call: the environment is not known at build time. */
export function mailProvider(): MailProvider | null {
  if (process.env.RESEND_API_KEY?.trim()) return "resend";
  if (process.env.NOOK_SMTP_URL?.trim()) return "smtp";
  return null;
}

/** Whether this deployment can send mail. */
export const mailEnabled = () => mailProvider() !== null;

function sender(): string {
  const from = process.env.NOOK_MAIL_FROM?.trim();
  if (from) return from;
  let host = "localhost";
  try {
    host = new URL(process.env.BETTER_AUTH_URL || "http://localhost").hostname;
  } catch {}
  return `Nook <no-reply@${host}>`;
}

const g = globalThis as { __nookMail?: { url: string; send: (m: Record<string, unknown>) => Promise<unknown> } };

async function smtp() {
  const url = process.env.NOOK_SMTP_URL!.trim();
  if (g.__nookMail?.url === url) return g.__nookMail.send;
  const { createTransport } = await import("nodemailer");
  const t = createTransport(url);
  g.__nookMail = { url, send: (m) => t.sendMail(m) };
  return g.__nookMail.send;
}

/** Resend's API (RESEND_API_URL points elsewhere only for tests). Rejects with Resend's own words when it refuses. */
async function resend(m: { from: string; to: string; subject: string; text: string; html: string }) {
  const base = (process.env.RESEND_API_URL?.trim() || "https://api.resend.com").replace(/\/+$/, "");
  const r = await fetch(`${base}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "content-type": "application/json" },
    body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) {
    // {"name":"validation_error","message":"The example.com domain is not verified…"}: the message says what to fix
    const body = (await r.json().catch(() => null)) as { message?: string; name?: string } | null;
    throw new Error(`Resend refused the message (HTTP ${r.status}${body?.name ? `, ${body.name}` : ""}): ${body?.message ?? r.statusText}`);
  }
}

/** Sends one message. Rejects when the provider refuses it; callers decide whether anyone waits for that. */
export async function sendMail(m: Mail): Promise<void> {
  const provider = mailProvider();
  if (!provider) {
    if (process.env.NODE_ENV !== "production") console.info(`[nook mail] to ${m.to}\nsubject: ${m.subject}\n${m.text}`);
    return;
  }
  // plain on purpose: no tracking pixels, no remote images, links go where they say
  const msg = { from: sender(), to: m.to, subject: m.subject, text: m.text, html: m.html };
  if (provider === "resend") return resend(msg);
  const send = await smtp();
  await send(msg);
}
