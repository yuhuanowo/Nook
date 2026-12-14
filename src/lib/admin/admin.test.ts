import { afterEach, describe, expect, it, vi } from "vitest";
import { adminEmails, isAdminUser } from "@/app/admin/_auth";
import { SiteSettingsPatch } from "./site-settings";
import { CommunityAction, StorageAction, UserAction } from "./actions";
import { dayIn, startOfDayIn } from "./data";
import { installLogBuffer, recentLogs } from "./log-buffer";

vi.mock("@/lib/auth/session", () => ({ getUser: async () => null }));
vi.mock("@/lib/db/server", () => ({ getServerDb: () => ({}) }));

afterEach(() => {
  delete process.env.NOOK_ADMIN_EMAILS;
});

describe("who is an admin", () => {
  it("reads NOOK_ADMIN_EMAILS case-insensitively", () => {
    process.env.NOOK_ADMIN_EMAILS = " Boss@Nook.test , second@nook.test,";
    expect(adminEmails()).toEqual(["boss@nook.test", "second@nook.test"]);
    expect(isAdminUser({ email: "BOSS@nook.test", emailVerified: true })).toBe(true);
    expect(isAdminUser({ email: "someone@nook.test", emailVerified: true })).toBe(false);
  });
  it("the admin role counts too; a ban always wins; nobody signed in isn't one", () => {
    expect(isAdminUser({ email: "x@y.z", role: "admin" })).toBe(true);
    process.env.NOOK_ADMIN_EMAILS = "boss@nook.test";
    expect(isAdminUser({ email: "boss@nook.test", emailVerified: true, banned: true })).toBe(false);
    expect(isAdminUser({ email: "x@y.z", role: "admin", banned: true })).toBe(false);
    expect(isAdminUser(null)).toBe(false);
  });
});

describe("site settings", () => {
  it("accepts a partial patch and null to clear", () => {
    expect(SiteSettingsPatch.safeParse({ registrationOpen: false }).success).toBe(true);
    expect(SiteSettingsPatch.safeParse({ announcement: null, maintenance: null }).success).toBe(true);
    expect(SiteSettingsPatch.safeParse({ announcement: { text: "期末考週", tone: "warning" } }).success).toBe(true);
  });
  it("rejects empty or oversized text and unknown tones", () => {
    expect(SiteSettingsPatch.safeParse({ announcement: { text: "   " } }).success).toBe(false);
    expect(SiteSettingsPatch.safeParse({ announcement: { text: "x".repeat(201) } }).success).toBe(false);
    expect(SiteSettingsPatch.safeParse({ announcement: { text: "hi", tone: "loud" } }).success).toBe(false);
    expect(SiteSettingsPatch.safeParse({ defaultHomeWidgets: Array(13).fill("clock") }).success).toBe(false);
  });
});

describe("admin actions are validated", () => {
  it("user actions", () => {
    expect(UserAction.safeParse({ action: "ban", reason: "spam", days: 7 }).success).toBe(true);
    expect(UserAction.safeParse({ action: "ban", days: 0 }).success).toBe(false);
    expect(UserAction.safeParse({ action: "setRole", role: "owner" }).success).toBe(false);
    expect(UserAction.safeParse({ action: "delete" }).success).toBe(false);
    expect(UserAction.safeParse({ action: "dropTable" }).success).toBe(false);
  });
  it("community and storage actions", () => {
    expect(CommunityAction.safeParse({ action: "closeRoom", code: "abc234" }).success).toBe(true);
    expect(CommunityAction.safeParse({ action: "removeFriendship", userId: "a" }).success).toBe(false);
    expect(StorageAction.safeParse({ action: "retry", fileId: "f1" }).success).toBe(true);
    expect(StorageAction.safeParse({ action: "wipe", fileId: "f1" }).success).toBe(false);
  });
});

describe("days in the site's time zone", () => {
  it("a Taipei evening is still that day; 00:30 Taipei is the next", () => {
    const evening = Date.UTC(2026, 11, 12, 15, 0); // 23:00 Taipei
    expect(dayIn(evening, "Asia/Taipei")).toBe("2026-12-12");
    expect(dayIn(evening + 90 * 60_000, "Asia/Taipei")).toBe("2026-12-13");
  });
  it("start of day is that midnight", () => {
    const t = Date.UTC(2026, 11, 12, 15, 0);
    expect(new Date(startOfDayIn(t, "Asia/Taipei")).toISOString()).toBe("2026-12-11T16:00:00.000Z");
  });
});

describe("server log tail", () => {
  it("keeps errors and warnings, newest first, and skips Node's experimental notices", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    installLogBuffer();
    console.error("[nook test] first");
    console.warn("(node:1) ExperimentalWarning: localStorage is not available");
    console.warn("[nook test] second");
    const tail = recentLogs().slice(0, 2);
    expect(tail.map((l) => l.text)).toEqual(["[nook test] second", "[nook test] first"]);
    expect(recentLogs().some((l) => l.text.includes("ExperimentalWarning"))).toBe(false);
    err.mockRestore();
    warn.mockRestore();
  });
});
