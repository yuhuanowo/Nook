import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// the module under test imports "@/lib/account-settings"; the vitest run has no alias, so stub it
vi.mock("@/lib/account-settings", () => ({ pushAccountSetting: vi.fn() }));

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const TOKENS = "nook.spotify.tokens";
const CLIENT = "nook.spotify.clientId";
const ALL_SCOPES =
  "streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state user-library-read user-library-modify playlist-read-private playlist-read-collaborative user-read-recently-played";
const OWN_ID = "0123456789abcdef0123456789abcdef";

// set the stub BEFORE the module is loaded: it reads localStorage at import time
globalThis.localStorage = memoryStorage() as unknown as Storage;
const auth = await import("./spotify-auth");

const tokens = (over: Record<string, unknown> = {}) => JSON.stringify({ access: "a", refresh: "r", expires: Date.now() + 3_600_000, clientId: OWN_ID, ...over });

beforeAll(() => {
  delete process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID;
});

beforeEach(() => {
  globalThis.localStorage = memoryStorage() as unknown as Storage;
  auth.spotifySignOut();
  localStorage.clear();
});

describe("Spotify Client ID", () => {
  it('reports "own" after setOwnClientId and null after clearOwnClientId', () => {
    expect(auth.spotifyClientIdSource()).toBeNull();
    expect(auth.setOwnClientId(OWN_ID)).toBe(true);
    expect(auth.spotifyClientIdSource()).toBe("own");
    expect(auth.spotifyClientId()).toBe(OWN_ID);
    auth.clearOwnClientId();
    expect(auth.spotifyClientIdSource()).toBeNull();
    expect(auth.spotifyClientId()).toBeNull();
  });

  it("your own app comes before the site's (a site's app lets in only its owner's list)", () => {
    const SITE_ID = "f".repeat(32);
    auth.useSpotifyAuth.setState({ site: SITE_ID });
    try {
      expect(auth.spotifyClientIdSource()).toBe("site");
      expect(auth.spotifyClientId()).toBe(SITE_ID);
      auth.setOwnClientId(OWN_ID);
      expect(auth.spotifyClientIdSource()).toBe("own");
      expect(auth.spotifyClientId()).toBe(OWN_ID);
      auth.clearOwnClientId();
      expect(auth.spotifyClientId()).toBe(SITE_ID);
    } finally {
      auth.useSpotifyAuth.setState({ site: null });
    }
  });

  it("setOwnClientId trims whitespace and accepts upper-case hex", () => {
    expect(auth.setOwnClientId(`  ${OWN_ID.toUpperCase()}\n`)).toBe(true);
    expect(localStorage.getItem(CLIENT)).toBe(OWN_ID.toUpperCase());
  });

  it("setOwnClientId rejects anything that is not 32 hex characters", () => {
    expect(auth.setOwnClientId("")).toBe(false);
    expect(auth.setOwnClientId(OWN_ID.slice(1))).toBe(false);
    expect(auth.setOwnClientId(OWN_ID + "0")).toBe(false);
    expect(auth.setOwnClientId("g".repeat(32))).toBe(false);
    expect(localStorage.getItem(CLIENT)).toBeNull();
    expect(auth.spotifyClientIdSource()).toBeNull();
  });

  it("adoptClientId stores only valid ids", () => {
    auth.adoptClientId("not-an-id");
    expect(localStorage.getItem(CLIENT)).toBeNull();
    auth.adoptClientId(OWN_ID);
    expect(localStorage.getItem(CLIENT)).toBe(OWN_ID);
  });
});

describe("spotifyMissingScopes", () => {
  it("is empty when signed out", () => {
    expect(auth.spotifyMissingScopes()).toEqual([]);
  });

  it("lists the two library scopes for older sign-ins without a scope field", () => {
    localStorage.setItem(TOKENS, tokens());
    expect(auth.spotifyMissingScopes()).toEqual(["user-library-read", "user-library-modify"]);
  });

  it("is empty when the granted scope covers everything", () => {
    localStorage.setItem(TOKENS, tokens({ scope: ALL_SCOPES }));
    expect(auth.spotifyMissingScopes()).toEqual([]);
  });

  it("lists only the scopes that were not granted", () => {
    localStorage.setItem(TOKENS, tokens({ scope: "streaming user-read-email" }));
    const missing = auth.spotifyMissingScopes();
    expect(missing).toContain("user-library-read");
    expect(missing).toContain("user-library-modify");
    expect(missing).not.toContain("streaming");
    expect(missing).not.toContain("user-read-email");
  });
});

describe("spotifySignOut", () => {
  it("clears the stored tokens and flips signedIn to false", () => {
    localStorage.setItem(TOKENS, tokens({ scope: ALL_SCOPES }));
    auth.useSpotifyAuth.setState({ signedIn: true });
    expect(auth.spotifySignedIn()).toBe(true);

    auth.spotifySignOut();

    expect(localStorage.getItem(TOKENS)).toBeNull();
    expect(auth.spotifySignedIn()).toBe(false);
    expect(auth.useSpotifyAuth.getState().signedIn).toBe(false);
  });
});
