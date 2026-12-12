import { studyUser } from "../_auth";
import { listJobs } from "@/lib/study/jobs";

/** Background work, newest first: what's running, what finished (and whether it was shown yet). */
export async function GET() {
  const user = await studyUser();
  if (user instanceof Response) return user;
  return Response.json({ jobs: await listJobs(user.id) });
}
