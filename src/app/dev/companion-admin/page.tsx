import { notFound } from "next/navigation";
import { Preview } from "./Preview";

/**
 * Development only: the companion's admin pieces on their own (the real home is the /admin
 * console, which mounts CompanionAdmin and AiUsage). 404 in production.
 */
export default function CompanionAdminPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Preview />;
}
