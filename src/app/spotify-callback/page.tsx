"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { finishSpotifyLogin } from "@/features/music/spotify-auth";
import { useMounted } from "@/engines/scene/text-hooks";

/** the reasons Spotify sends back that have their own sentence; anything else gets the generic one */
const WHY: Record<string, "cancelled" | "interrupted"> = {
  access_denied: "cancelled",
  "missing-code": "interrupted",
};
type Failure = { kind: "cancelled" | "interrupted" | "failed"; code: string };

/** Spotify sends the listener back here after sign-in; trade the code, then go back to the room. */
export default function SpotifyCallback() {
  const [error, setError] = useState<Failure | null>(null);
  const t = useTranslations("spotify");
  // the server doesn't know the room's language: the text waits for mount
  const mounted = useMounted();
  useEffect(() => {
    void finishSpotifyLogin().then((r) => {
      if (r.ok) location.replace(r.returnTo + (r.returnTo.includes("?") ? "&" : "?") + "spotify=connected");
      else setError({ kind: WHY[r.error ?? ""] ?? "failed", code: r.error ?? "" });
    });
  }, []);
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6 text-center text-foreground">
      <div className="space-y-3">
        <p className="text-sm">{!mounted ? "" : !error ? t("connecting") : error.kind === "failed" ? t("failed", { error: error.code }) : t(error.kind)}</p>
        {mounted && error && (
          <Link href="/" className="text-sm underline underline-offset-4">
            {t("back")}
          </Link>
        )}
      </div>
    </main>
  );
}
