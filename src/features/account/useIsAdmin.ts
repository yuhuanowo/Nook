"use client";

import { useCached } from "@/lib/cache";

/** Whether this signed-in person administers the site (the server decides). Setup details are for them; everyone else gets a plain line. */
export function useIsAdmin() {
  const { value } = useCached<{ admin: boolean }>("account.admin", () => fetch("/api/admin/whoami").then((r) => (r.ok ? (r.json() as Promise<{ admin: boolean }>) : undefined)));
  return !!value?.admin;
}
