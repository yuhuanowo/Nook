import { cache } from "react";
import { headers } from "next/headers";
import { getAuth } from "./server";

/** Session user for route handlers / server code, or null when signed out (looked up once per request). */
export const getUser = cache(async () => {
  const session = await getAuth().api.getSession({ headers: await headers() });
  return session?.user ?? null;
});
