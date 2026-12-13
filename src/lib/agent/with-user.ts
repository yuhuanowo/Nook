import { getUser } from "@/lib/auth/session";
import { asUser } from "./creds";

/**
 * A route handler that runs as the signed-in person: their own key when they chose one, Nook's
 * otherwise (creds.ts). Everything the handler starts — sessions, jobs, OCR, embeddings — inherits it.
 */
export function withUserCreds<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const user = process.env.DATABASE_URL ? await getUser().catch(() => null) : null;
    return asUser(user?.id ?? null, () => handler(...args));
  };
}
