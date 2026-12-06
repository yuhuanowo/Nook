"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { finishSpotifyLogin } from "@/features/music/spotify-auth";

const WHY: Record<string, string> = {
  access_denied: "你取消了 Spotify 登入。",
  "missing-code": "登入流程中斷了，請回到 Nook 再試一次。",
};

/** Spotify sends the listener back here after sign-in; trade the code, then go back to the room. */
export default function SpotifyCallback() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void finishSpotifyLogin().then((r) => {
      if (r.ok) location.replace(r.returnTo + (r.returnTo.includes("?") ? "&" : "?") + "spotify=connected");
      else setError(WHY[r.error ?? ""] ?? `Spotify 登入失敗（${r.error}）。`);
    });
  }, []);
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6 text-center text-foreground">
      <div className="space-y-3">
        <p className="text-sm">{error ?? "正在連上 Spotify…"}</p>
        {error && (
          <Link href="/" className="text-sm underline underline-offset-4">
            回到 Nook
          </Link>
        )}
      </div>
    </main>
  );
}
