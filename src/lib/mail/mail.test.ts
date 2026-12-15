import { afterEach, describe, expect, it, vi } from "vitest";
import { mailEnabled, sendMail } from "./index";
import { renderMail } from "./templates";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.restoreAllMocks();
});

describe("mail", () => {
  it("is on only when NOOK_SMTP_URL is set", () => {
    delete process.env.NOOK_SMTP_URL;
    expect(mailEnabled()).toBe(false);
    process.env.NOOK_SMTP_URL = "  ";
    expect(mailEnabled()).toBe(false);
    process.env.NOOK_SMTP_URL = "smtp://localhost:2525";
    expect(mailEnabled()).toBe(true);
  });

  it("is logged in development without SMTP, and never in production", async () => {
    delete process.env.NOOK_SMTP_URL;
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
