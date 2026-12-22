import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { mailEnabled, mailProvider, sendMail } from "./index";
import { renderMail } from "./templates";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.restoreAllMocks();
});

describe("mail", () => {
  it("is on only when NOOK_SMTP_URL is set", () => {
    delete process.env.NOOK_SMTP_URL;
    delete process.env.RESEND_API_KEY;
    expect(mailEnabled()).toBe(false);
    process.env.NOOK_SMTP_URL = "  ";
    expect(mailEnabled()).toBe(false);
    process.env.NOOK_SMTP_URL = "smtp://localhost:2525";
    expect(mailEnabled()).toBe(true);
  });

  it("uses Resend when RESEND_API_KEY is set, over SMTP", () => {
    delete process.env.NOOK_SMTP_URL;
    process.env.RESEND_API_KEY = "re_test";
    expect(mailProvider()).toBe("resend");
    process.env.NOOK_SMTP_URL = "smtp://localhost:2525";
    expect(mailProvider()).toBe("resend");
    delete process.env.RESEND_API_KEY;
    expect(mailProvider()).toBe("smtp");
  });

  it("sends through Resend's API, and says what Resend said when it refuses", async () => {
    const got: { auth?: string; body: Record<string, unknown> }[] = [];
    const read = (req: IncomingMessage) =>
      new Promise<string>((ok) => {
        let b = "";
        req.on("data", (c) => (b += c));
        req.on("end", () => ok(b));
      });
    let refuse = false;
    const server = createServer(async (req, res) => {
      const body = JSON.parse(await read(req));
      got.push({ auth: req.headers.authorization, body });
      res.writeHead(refuse ? 403 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(refuse ? { name: "validation_error", message: "The example.com domain is not verified." } : { id: "m1" }));
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      delete process.env.NOOK_SMTP_URL;
      Object.assign(process.env, {
        RESEND_API_KEY: "re_test_123",
        RESEND_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        NOOK_MAIL_FROM: "Nook <hi@example.com>",
      });
      await sendMail({ to: "kim@example.com", subject: "s", text: "t", html: "<p>t</p>" });
      expect(got[0].auth).toBe("Bearer re_test_123");
      expect(got[0].body).toEqual({ from: "Nook <hi@example.com>", to: ["kim@example.com"], subject: "s", text: "t", html: "<p>t</p>" });
      refuse = true;
      await expect(sendMail({ to: "kim@example.com", subject: "s", text: "t", html: "" })).rejects.toThrow(/HTTP 403, validation_error.*not verified/);
    } finally {
      server.close();
    }
  });

  it("is logged in development without SMTP, and never in production", async () => {
    delete process.env.NOOK_SMTP_URL;
    delete process.env.RESEND_API_KEY;
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const m = { to: "a@example.com", subject: "s", text: "https://x/reset?token=abc", html: "" };
    Object.assign(process.env, { NODE_ENV: "development" });
    await sendMail(m);
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toContain("token=abc");
    Object.assign(process.env, { NODE_ENV: "production" });
    await sendMail(m);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("writes short plain mail in the person's language, with the link in text and HTML and nothing remote", () => {
    for (const lang of ["en", "zh-TW"] as const) {
      for (const kind of ["reset", "verify"] as const) {
        const url = "https://nook.example/reset-password?token=a&b=1";
        const m = renderMail(kind, lang, { to: "kim@example.com", name: "<Kim>", url });
        expect(m.subject.length).toBeGreaterThan(5);
        expect(m.text).toContain(url);
        expect(m.html).toContain("token=a&amp;b=1");
        expect(m.html).toContain("&lt;Kim&gt;");
        expect(m.html).not.toMatch(/<img|<script|<style|src=|https?:\/\/[^"]*\.(png|gif|jpg)/i);
        expect(m.text.split("\n").length).toBeLessThan(12);
      }
    }
    expect(renderMail("reset", "en", { to: "a@b.c", url: "https://x" }).text).toMatch(/one hour/);
    expect(renderMail("reset", "zh-TW", { to: "a@b.c", url: "https://x" }).text).toMatch(/一小時/);
  });
});
