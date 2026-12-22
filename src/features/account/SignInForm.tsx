"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { Button, Input, Label, PasswordInput } from "@yuhuanowo/yunui";
import { OAUTH_ICONS, OAuthButtons } from "@yuhuanowo/yunui/patterns";
import { requestPasswordReset, signIn, signUp } from "@/lib/auth/client";
import { readCache, writeCache } from "@/lib/cache";
import type { ProviderInfo } from "@/lib/auth/providers";
import { useTranslations } from "next-intl";

export interface AuthStatus {
  enabled: boolean;
  providers: ProviderInfo[];
  email: boolean;
  /** the server can send mail (Resend or SMTP): "forgot password" exists */
  mail?: boolean;
  /** a new account can be made with an email and a password here */
  emailSignUp?: boolean;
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

/** Better Auth's error codes we have words for */
const ERR = {
  INVALID_EMAIL_OR_PASSWORD: "INVALID_EMAIL_OR_PASSWORD",
  USER_ALREADY_EXISTS: "USER_ALREADY_EXISTS",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "USER_ALREADY_EXISTS",
  PASSWORD_TOO_SHORT: "PASSWORD_TOO_SHORT",
  INVALID_EMAIL: "INVALID_EMAIL",
} as const;

/**
 * Sign in / sign up, Yunxin's way (YunUI AuthShell content): email and
 * password first, then the providers this site has set up as round marks
 * under "或使用". Used on /login and inside Settings → 帳號.
 */
export function SignInForm({ status, onDone, callbackURL }: { status: AuthStatus; onDone: () => void | Promise<void>; callbackURL: string }) {
  const t = useTranslations("account");
  const [mode, setMode] = useState<"in" | "up" | "forgot">("in");
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the form's own messages under the fields (not the browser's pop-up bubble)
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [redirecting, setRedirecting] = useState<string | null>(null);

  const providers = [
    ...status.providers.map((p) => ({
      id: p.id,
      name: p.name,
      icon: p.kind === "oidc" ? <KeyRound className="size-5" /> : OAUTH_ICONS[p.kind],
    })),
    // development only: the ones not set up yet, greyed out (Settings → 帳號 says how to set them up)
    ...(status.callbackBase
      ? (status.missing ?? []).map((p) => ({
          id: p.id,
          name: t("login.notSetUp", { name: p.name }),
          icon: p.kind === "oidc" ? <KeyRound className="size-5" /> : OAUTH_ICONS[p.kind],
          disabled: true,
        }))
      : []),
  ];

  return (
    <div>
      <h1 className={`${mode === "forgot" ? "mb-2" : "mb-6"} text-center text-xl font-semibold`}>
        {mode === "in" ? t("login.signInTitle") : mode === "up" ? t("login.signUpTitle") : t("login.forgotTitle")}
      </h1>
      {mode === "forgot" && !sent && <p className="mb-6 text-center text-sm text-muted-foreground">{t("login.forgotDesc")}</p>}
      {error && <div className="mb-4 rounded-lg border border-error-soft bg-error-soft p-3 text-sm text-error">{error}</div>}
      {status.email && mode === "forgot" && sent && (
        <div className="space-y-4">
          <p className="rounded-lg border border-border bg-muted/30 p-3 text-sm" role="status">
            {t("login.forgotSent")}
          </p>
          <Button variant="secondary" className="w-full" onClick={() => (setMode("in"), setSent(false))}>
            {t("login.backToSignIn")}
          </Button>
        </div>
      )}
      {status.email && !(mode === "forgot" && sent) && (
        <form
          className="space-y-4"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const bad: { email?: string; password?: string } = {};
            if (!email.trim()) bad.email = t("login.emailRequired");
            else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) bad.email = t("login.errors.INVALID_EMAIL");
            if (mode !== "forgot" && !password) bad.password = t("login.passwordRequired");
            else if (mode === "up" && password.length < 8) bad.password = t("login.errors.PASSWORD_TOO_SHORT");
            setFieldErrors(bad);
            if (bad.email || bad.password) return;
            setBusy(true);
            setError(null);
            if (mode === "forgot") {
              // the same answer whether or not the address has an account
              const f = await requestPasswordReset({
                email: email.trim(),
                redirectTo: "/reset-password",
              }).catch(() => null);
              setBusy(false);
              if (f?.error?.status === 429) return setError(t("login.tooMany"));
              if (!f || f.error) return setError(t("login.unreachable"));
              return setSent(true);
            }
            const r =
              mode === "up"
                ? await signUp.email({
                    email,
                    password,
                    name: name.trim() || email.split("@")[0],
                    callbackURL: "/",
                  })
                : await signIn.email({ email, password });
            setBusy(false);
            const code = ERR[(r.error?.code ?? "") as keyof typeof ERR];
            if (r.error) return setError(code ? t(`login.errors.${code}`) : (r.error.message ?? t("login.failed")));
            await onDone();
          }}
        >
          {mode === "up" && (
            <div>
              <Label htmlFor="auth-name" size="sm">
                {t("login.name")}
              </Label>
              <Input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("login.namePlaceholder")} maxLength={40} autoComplete="nickname" />
            </div>
          )}
          <div>
            <Label htmlFor="auth-email" size="sm">
              {t("login.email")}
            </Label>
            <Input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => (setEmail(e.target.value), setFieldErrors((x) => ({ ...x, email: undefined })))}
              placeholder="you@example.com"
              required
              autoComplete="email"
              error={fieldErrors.email}
            />
          </div>
          {mode !== "forgot" && (
            <div>
              <Label htmlFor="auth-password" size="sm">
                {t("login.password")}
              </Label>
              <PasswordInput
                id="auth-password"
                value={password}
                onChange={(e) => (setPassword(e.target.value), setFieldErrors((x) => ({ ...x, password: undefined })))}
                placeholder={mode === "up" ? t("login.passwordNew") : t("login.passwordMine")}
                required
                autoComplete={mode === "up" ? "new-password" : "current-password"}
                error={fieldErrors.password}
              />
              {mode === "in" && status.mail && (
                <div className="mt-1.5 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-auto px-1 py-0 text-xs text-muted-foreground hover:text-foreground hover:underline"
                    onClick={() => (setMode("forgot"), setError(null), setFieldErrors({}))}
                  >
                    {t("login.forgot")}
                  </Button>
                </div>
              )}
            </div>
          )}
          <Button type="submit" variant="primary" className="w-full" loading={busy}>
            {mode === "in" ? t("login.signIn") : mode === "up" ? t("login.signUp") : t("login.forgotSend")}
          </Button>
          {mode === "forgot" && (
            <Button type="button" variant="ghost" className="w-full" onClick={() => (setMode("in"), setError(null), setFieldErrors({}))}>
              {t("login.backToSignIn")}
            </Button>
          )}
        </form>
      )}
      {mode !== "forgot" && (
        <OAuthButtons
          className={status.email ? "mt-6" : undefined}
          providers={providers}
          loadingId={redirecting}
          dividerLabel={status.email ? t("login.or") : null}
          buttonLabel={(n) =>
            t(mode === "in" ? "login.withProvider" : "login.withProviderUp", {
              name: n,
            })
          }
          onSelect={async (id) => {
            setRedirecting(id);
            setError(null);
            const r = await signIn
              .social({
                provider: id,
                callbackURL,
                errorCallbackURL: callbackURL,
              })
              .catch((e: Error) => ({ error: e }));
            if (r && "error" in r && r.error) {
              setRedirecting(null);
              setError(r.error.message ?? t("login.unreachable"));
            }
          }}
        />
      )}
      {!status.email && providers.length === 0 && <p className="text-center text-sm text-muted-foreground">{t("login.closed")}</p>}
      {status.email && mode !== "forgot" && (status.emailSignUp !== false || mode === "up") && (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "in" ? t("login.noAccount") : t("login.haveAccount")}
          <Button
            variant="ghost"
            size="sm"
            className="h-auto px-1 py-0 text-foreground hover:underline"
            onClick={() => {
              setMode(mode === "in" ? "up" : "in");
              setError(null);
              setFieldErrors({});
            }}
          >
            {mode === "in" ? t("login.toSignUp") : t("login.toSignIn")}
          </Button>
        </p>
      )}
    </div>
  );
}
