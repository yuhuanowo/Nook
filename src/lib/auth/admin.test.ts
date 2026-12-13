import { afterEach, describe, expect, it, vi } from "vitest";

const who = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("./session", () => ({ getUser: async () => who.user }));

import { isAdmin, requireAdmin } from "./admin";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  who.user = null;
});

describe("admins", () => {
  it("are the emails in NOOK_ADMIN_EMAILS, case-insensitive", () => {
    process.env.NOOK_ADMIN_EMAILS = " Boss@Example.com , ops@example.com";
    expect(isAdmin({ email: "boss@example.com" })).toBe(true);
    expect(isAdmin({ email: "OPS@example.com" })).toBe(true);
    expect(isAdmin({ email: "student@example.com" })).toBe(false);
    expect(isAdmin(null)).toBe(false);
    process.env.NOOK_ADMIN_EMAILS = "";
    expect(isAdmin({ email: "" })).toBe(false);
  });

  it("guard admin routes: 401 signed out, 403 for everyone else", async () => {
    process.env.DATABASE_URL = "postgres://unit";
    process.env.NOOK_ADMIN_EMAILS = "boss@example.com";
    expect(((await requireAdmin()) as Response).status).toBe(401);
    who.user = { id: "u2", email: "student@example.com" };
    expect(((await requireAdmin()) as Response).status).toBe(403);
    who.user = { id: "u1", email: "boss@example.com" };
    expect(await requireAdmin()).toEqual({ id: "u1", email: "boss@example.com" });
  });
});
