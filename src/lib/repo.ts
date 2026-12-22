/** Where the project lives: every link to it in the app starts from this one constant. */
export const REPO_URL = "https://github.com/yuhuanowo/Nook";
export const DOCS_URL = `${REPO_URL}/tree/main/docs`;
export const ISSUES_URL = `${REPO_URL}/issues`;

/**
 * Where this site's source is (AGPL-3.0 §13: whoever runs a modified Nook must offer its users that source).
 * A self-host sets NOOK_SOURCE_URL to its own fork; without it, or with something that isn't an http(s) URL,
 * the upstream repo.
 */
export function sourceUrl(value: string | null | undefined): string {
  const v = value?.trim();
  if (!v) return REPO_URL;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : REPO_URL;
  } catch {
    return REPO_URL;
  }
}
