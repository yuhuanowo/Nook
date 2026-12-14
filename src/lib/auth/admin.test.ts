import { afterEach, describe, expect, it, vi } from "vitest";

const who = vi.hoisted(() => ({ user: null as null | { id: string; email: string; emailVerified?: boolean; role?: string } }));
vi.mock("./session", () => ({ getUser: async () => who.user }));

import { isAdmin, requireAdmin } from "./admin";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  who.user = null;
});

describe("admins", () => {
  it("are the listed emails once the provider verified them, case-insensitive", () => {
    process.env.NOOK_ADMIN_EMAILS = " Boss@Example.com , ops@example.com";
    expect(isAdmin({ email: "boss@example.com", emailVerified: true })).toBe(true);
    expect(isAdmin({ email: "OPS@example.com", emailVerified: true })).toBe(true);
    expect(isAdmin({ email: "student@example.com", emailVerified: true })).toBe(false);
    expect(isAdmin(null)).toBe(false);
    process.env.NOOK_ADMIN_EMAILS = "";
    expect(isAdmin({ email: "", emailVerified: true })).toBe(false);
  });

  it("a listed address nobody verified is not an admin (anyone can type it into the sign-up form)", () => {
    process.env.NOOK_ADMIN_EMAILS = "boss@example.com";
    expect(isAdmin({ email: "boss@example.com" })).toBe(false);
    expect(isAdmin({ email: "boss@example.com", emailVerified: false })).toBe(false);
    expect(isAdmin({ email: "boss@example.com", emailVerified: null })).toBe(false);
  });

  it("the admin role is enough, listed or not, verified or not; a ban beats both", () => {
    process.env.NOOK_ADMIN_EMAILS = "boss@example.com";
    expect(isAdmin({ email: "anyone@example.com", role: "admin" })).toBe(true);
    expect(isAdmin({ email: "anyone@example.com", role: "user", emailVerified: true })).toBe(false);
    expect(isAdmin({ email: "anyone@example.com", role: "admin", banned: true })).toBe(false);
    expect(isAdmin({ email: "boss@example.com", emailVerified: true, banned: true })).toBe(false);
  });

  it("guard admin routes: 401 signed out, 403 for everyone else, 403 for an unverified listed address", async () => {
    process.env.DATABASE_URL = "postgres://unit";
    process.env.NOOK_ADMIN_EMAILS = "boss@example.com";
    expect(((await requireAdmin()) as Response).status).toBe(401);
    who.user = { id: "u2", email: "student@example.com" };
    expect(((await requireAdmin()) as Response).status).toBe(403);
    who.user = { id: "u3", email: "boss@example.com", emailVerified: false };
    expect(((await requireAdmin()) as Response).status).toBe(403);
    who.user = { id: "u1", email: "boss@example.com", emailVerified: true };
    expect(await requireAdmin()).toEqual({ id: "u1", email: "boss@example.com" });
    who.user = { id: "u4", email: "owner@example.com", role: "admin" };
    expect(await requireAdmin()).toEqual({ id: "u4", email: "owner@example.com" });
  });
});
