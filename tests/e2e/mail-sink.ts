import { createServer, type Server } from "node:net";

/*
 * A tiny SMTP server for tests: takes every message the app sends (the dev server runs with
 * NOOK_SMTP_URL=smtp://127.0.0.1:<port>) and keeps it, decoded, so a test can read the link inside.
 */

export interface Captured {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const qp = (s: string) => s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
const decodeBody = (enc: string, body: string) =>
  /base64/i.test(enc) ? Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8") : /quoted-printable/i.test(enc) ? Buffer.from(qp(body), "latin1").toString("utf8") : body;
const word = (s: string) =>
  s.replace(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi, (_, k: string, v: string) =>
    k.toUpperCase() === "B" ? Buffer.from(v, "base64").toString("utf8") : Buffer.from(qp(v.replace(/_/g, " ")), "latin1").toString("utf8"),
  );

function parts(raw: string): { type: string; enc: string; body: string }[] {
  const cut = /\r?\n\r?\n/.exec(raw);
  const head = cut ? raw.slice(0, cut.index) : raw;
  const body = cut ? raw.slice(cut.index + cut[0].length) : "";
  const type = /^content-type:\s*([^;\r\n]+)/im.exec(head)?.[1]?.trim().toLowerCase() ?? "text/plain";
  const boundary = /boundary="?([^";\r\n]+)"?/i.exec(head)?.[1];
  if (boundary && type.startsWith("multipart/"))
    return body
      .split(`--${boundary}`)
      .slice(1)
      .filter((p) => !p.startsWith("--"))
      .flatMap((p) => parts(p.replace(/^\r?\n/, "")));
  return [{ type, enc: /^content-transfer-encoding:\s*(\S+)/im.exec(head)?.[1] ?? "7bit", body }];
}

export async function startMailSink(port: number): Promise<{ mails: Captured[]; close: () => Promise<void> }> {
  const mails: Captured[] = [];
  const server: Server = createServer((sock) => {
    let to = "";
    let data: string[] | null = null;
    let buf = "";
    sock.setEncoding("utf8");
    sock.write("220 sink ESMTP\r\n");
    sock.on("data", (chunk: string) => {
      buf += chunk;
      for (;;) {
        if (data) {
          const end = buf.indexOf("\r\n.\r\n");
          if (end < 0) return;
          const raw = buf.slice(0, end).replace(/\r\n\.\./g, "\r\n.");
          buf = buf.slice(end + 5);
          data = null;
          const ps = parts(raw);
          const pick = (t: string) =>
            ps
              .filter((p) => p.type === t)
              .map((p) => decodeBody(p.enc, p.body))
              .join("");
          mails.push({ to, subject: word(/^subject:\s*(.*(?:\r?\n[ \t].*)*)/im.exec(raw)?.[1]?.replace(/\r?\n[ \t]/g, "") ?? ""), text: pick("text/plain"), html: pick("text/html") });
          sock.write("250 queued\r\n");
          continue;
        }
        const nl = buf.indexOf("\r\n");
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO" || cmd === "HELO") sock.write("250-sink\r\n250 8BITMIME\r\n");
        else if (cmd === "MAIL") sock.write("250 ok\r\n");
        else if (cmd === "RCPT") {
          to = /<([^>]*)>/.exec(line)?.[1] ?? "";
          sock.write("250 ok\r\n");
        } else if (cmd === "DATA") {
          data = [];
          sock.write("354 go\r\n");
        } else if (cmd === "QUIT") {
          sock.write("221 bye\r\n");
          sock.end();
        } else sock.write("250 ok\r\n");
      }
    });
    sock.on("error", () => {});
  });
  await new Promise<void>((resolve, reject) => (server.once("error", reject), server.listen(port, "127.0.0.1", resolve)));
  return { mails, close: () => new Promise((r) => server.close(() => r())) };
}

/** the first link in the newest message to `to` */
export const linkTo = (mails: Captured[], to: string) => /https?:\/\/\S+/.exec([...mails].reverse().find((m) => m.to.toLowerCase() === to.toLowerCase())?.text ?? "")?.[0] ?? null;
