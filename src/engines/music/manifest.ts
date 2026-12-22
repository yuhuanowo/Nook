import { z } from "zod";
import type { Mood } from "./types";

export const manifestEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  artist: z.string().min(1),
  /** same-origin path under /music/ or an https URL that sends CORS headers */
  url: z.string().regex(/^(\/|https:\/\/)/, "url must start with / or https://"),
  /** licence must be recorded, e.g. "CC0", "CC-BY 4.0" */
  license: z.string().min(1),
  /** where the track came from (page URL / author site), for attribution */
  source: z.string().min(1),
  mood: z.enum(["chill", "jazzy", "sleepy", "piano", "ambient", "bossa", "chiptune"]).optional(),
});

export type ManifestEntry = z.infer<typeof manifestEntrySchema> & { mood?: Mood };

/** Keep valid entries (unique ids), report the rest. Never throws. */
export function validateManifest(json: unknown): { tracks: ManifestEntry[]; errors: string[] } {
  if (!Array.isArray(json)) return { tracks: [], errors: ["manifest must be an array"] };
  const tracks: ManifestEntry[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  json.forEach((raw, i) => {
    const r = manifestEntrySchema.safeParse(raw);
    if (!r.success) {
      errors.push(`#${i}: ${r.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`);
    } else if (seen.has(r.data.id)) {
      errors.push(`#${i}: duplicate id ${r.data.id}`);
    } else {
      seen.add(r.data.id);
      tracks.push(r.data);
    }
  });
  return { tracks, errors };
}
