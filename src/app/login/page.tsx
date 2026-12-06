"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSessionUser } from "@/lib/auth/session-client";
import { AuthShell } from "@yuhuanowo/yunui/patterns";
import { SignInForm, useAuthStatus } from "@/features/account/SignInForm";

/** Sign in / sign up — its own page. Settings → 帳號 is for managing the account once you're in. */
export default function LoginPage() {
  const status = useAuthStatus();
  const router = useRouter();
  const user = useSessionUser((s) => s.user);
  // already signed in: nothing to do here
  useEffect(() => void useSessionUser.getState().refresh(), []);
  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);
  return (
    <AuthShell
      homeHref="/"
      brand={
        <span className="flex items-baseline gap-1.5 text-lg font-semibold">
          窩<span className="font-clock-pixel text-xl font-medium">Nook</span>
        </span>
      }
      footer={<p>不登入也能用：任務和紀錄會存在這台裝置。</p>}
    >
      {status ? <SignInForm status={status} callbackURL="/" onDone={() => router.push("/")} /> : <div className="h-72" />}
    </AuthShell>
  );
}
