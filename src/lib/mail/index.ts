/*
 * Optional outgoing mail (password reset, address verification). Off unless NOOK_SMTP_URL is set
 * (smtp://user:pass@host:587, or smtps:// for implicit TLS); NOOK_MAIL_FROM is the sender.
 * Without SMTP nothing is sent: in development the message is printed to the server log so a flow can be
 * tried end to end; in production it is dropped and never logged (the text holds a sign-in link).
 */

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Whether this deployment can send mail. Read per call: the environment is not known at build time. */
export const mailEnabled = () => !!process.env.NOOK_SMTP_URL?.trim();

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

async function transport() {
  const url = process.env.NOOK_SMTP_URL!.trim();
  if (g.__nookMail?.url === url) return g.__nookMail.send;
  const { createTransport } = await import("nodemailer");
  const t = createTransport(url);
  g.__nookMail = { url, send: (m) => t.sendMail(m) };
  return g.__nookMail.send;
}

/** Sends one message. Rejects when the SMTP server refuses it; callers decide whether anyone waits for that. */
export async function sendMail(m: Mail): Promise<void> {
  if (!mailEnabled()) {
    if (process.env.NODE_ENV !== "production") console.info(`[nook mail] to ${m.to}\nsubject: ${m.subject}\n${m.text}`);
    return;
  }
  const send = await transport();
  // plain on purpose: no tracking pixels, no remote images, links go where they say
  await send({ from: sender(), to: m.to, subject: m.subject, text: m.text, html: m.html });
}
