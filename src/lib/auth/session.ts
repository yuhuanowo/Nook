import { headers } from "next/headers";
import { getAuth } from "./server";

/** Session user for route handlers / server code, or null when signed out. */
export async function getUser() {
  const session = await getAuth().api.getSession({ headers: await headers() });
  return session?.user ?? null;
}
