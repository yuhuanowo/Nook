"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { Button, Input, Label, PasswordInput } from "@yuhuanowo/yunui";
import { OAUTH_ICONS, OAuthButtons } from "@yuhuanowo/yunui/patterns";
import { signIn, signUp } from "@/lib/auth/client";
import { readCache, writeCache } from "@/lib/cache";
import type { ProviderInfo } from "@/lib/auth/providers";

export interface AuthStatus {
  enabled: boolean;
  providers: ProviderInfo[];
  email: boolean;
  missing?: ProviderInfo[];
  callbackBase?: string | null;
}

// asked once per visit, and the last answer remembered between visits: every place that
// needs it has an answer at once (no flash); a fresh one replaces it when it arrives
let known: AuthStatus | null = typeof window === "undefined" ? null : (readCache<AuthStatus>("site.auth-status") ?? null);
let asking: Promise<AuthStatus> | null = null;
const askStatus = () =>
  (asking ??= fetch("/api/auth-status")
    .then((r) => (r.ok ? (r.json() as Promise<AuthStatus>) : Promise.reject(new Error(String(r.status)))))
    .then((s) => {
      writeCache("site.auth-status", s);
      return (known = s);
    })
    .catch(() => known ?? { enabled: false, providers: [], email: false }));

/** What sign-in this site offers; null only while it's first being asked (show a placeholder, not "closed"). */
export function useAuthStatus() {
  const [s, set] = useState<AuthStatus | null>(known);
  useEffect(() => {
    void askStatus().then(set);
  }, []);
  return s;
}

const ERR: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "信箱或密碼不對。",
  USER_ALREADY_EXISTS: "這個信箱已經註冊過了，直接登入就好。",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "這個信箱已經註冊過了，直接登入就好。",
  PASSWORD_TOO_SHORT: "密碼至少要 8 個字。",
  INVALID_EMAIL: "信箱格式不對。",
};

/**
 * Sign in / sign up, Yunxin's way (YunUI AuthShell content): email and
 * password first, then the providers this site has set up as round marks
 * under "或使用". Used on /login and inside Settings → 帳號.
 */
export function SignInForm({ status, onDone, callbackURL }: { status: AuthStatus; onDone: () => void | Promise<void>; callbackURL: string }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState<string | null>(null);

  const providers = [
    ...status.providers.map((p) => ({ id: p.id, name: p.name, icon: p.kind === "oidc" ? <KeyRound className="size-5" /> : OAUTH_ICONS[p.kind] })),
    // development only: the ones not set up yet, greyed out (Settings → 帳號 says how to set them up)
    ...(status.callbackBase
      ? (status.missing ?? []).map((p) => ({ id: p.id, name: `${p.name}（還沒設定）`, icon: p.kind === "oidc" ? <KeyRound className="size-5" /> : OAUTH_ICONS[p.kind], disabled: true }))
      : []),
  ];

  return (
    <div>
      <h1 className="mb-6 text-center text-xl font-semibold">{mode === "in" ? "登入窩 Nook" : "建立帳號"}</h1>
      {error && <div className="mb-4 rounded-lg border border-error-soft bg-error-soft p-3 text-sm text-error">{error}</div>}
      {status.email && (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const r = mode === "up" ? await signUp.email({ email, password, name: name.trim() || email.split("@")[0] }) : await signIn.email({ email, password });
            setBusy(false);
            if (r.error) return setError(ERR[r.error.code ?? ""] ?? r.error.message ?? "沒有成功，再試一次。");
            await onDone();
          }}
        >
          {mode === "up" && (
            <div>
              <Label htmlFor="auth-name" size="sm">
                名字
              </Label>
              <Input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="朋友會看到的名字" maxLength={40} autoComplete="nickname" />
            </div>
          )}
          <div>
            <Label htmlFor="auth-email" size="sm">
              信箱
            </Label>
            <Input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoComplete="email" />
          </div>
          <div>
            <Label htmlFor="auth-password" size="sm">
              密碼
            </Label>
            <PasswordInput
              id="auth-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "up" ? "至少 8 個字" : "你的密碼"}
              minLength={8}
              required
              autoComplete={mode === "up" ? "new-password" : "current-password"}
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" loading={busy}>
            {mode === "in" ? "登入" : "建立帳號"}
          </Button>
        </form>
      )}
      <OAuthButtons
        className={status.email ? "mt-6" : undefined}
        providers={providers}
        loadingId={redirecting}
        dividerLabel={status.email ? "或使用" : null}
        buttonLabel={(n) => `用 ${n} ${mode === "in" ? "登入" : "註冊"}`}
        onSelect={async (id) => {
          setRedirecting(id);
          setError(null);
          const r = await signIn.social({ provider: id, callbackURL, errorCallbackURL: callbackURL }).catch((e: Error) => ({ error: e }));
          if (r && "error" in r && r.error) {
            setRedirecting(null);
            setError(r.error.message ?? "連不上登入服務，再試一次。");
          }
        }}
      />
      {!status.email && providers.length === 0 && <p className="text-center text-sm text-muted-foreground">這個網站還沒開放登入。</p>}
      {status.email && (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "in" ? "還沒有帳號？" : "已經有帳號了？"}
          <Button
            variant="ghost"
            size="sm"
            className="h-auto px-1 py-0 text-foreground hover:underline"
            onClick={() => {
              setMode(mode === "in" ? "up" : "in");
              setError(null);
            }}
          >
            {mode === "in" ? "註冊" : "登入"}
          </Button>
        </p>
      )}
    </div>
  );
}
