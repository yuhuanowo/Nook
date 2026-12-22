"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Label, PasswordInput } from "@yuhuanowo/yunui";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { CircleCheck, KeyRound, TriangleAlert } from "lucide-react";
import { resetPassword } from "@/lib/auth/client";
import { useMounted } from "@/engines/scene/text-hooks";

/**
 * Where a reset link lands (mailed from "Forgot password?", or handed over by an administrator). One field pair,
 * one answer. The link works once, for one hour; every device the account was signed in on is signed out.
 */
export default function ResetPasswordPage() {
  const t = useTranslations("account");
  // the server doesn't know the room's language: the text waits for mount
  const mounted = useMounted();
  const router = useRouter();
  const token = mounted ? new URLSearchParams(location.search).get("token") : null;
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [dead, setDead] = useState(false);
  const [errors, setErrors] = useState<{ password?: string; again?: string; form?: string }>({});
  if (!mounted) return <main className="min-h-dvh bg-background" />;

  const state: "form" | "done" | "dead" = done ? "done" : dead || !token ? "dead" : "form";
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6 text-foreground">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6">
        <p className="mb-6 flex items-baseline justify-center gap-1.5 text-lg font-semibold">
          {t("login.brand")}
          <span className="font-clock-pixel text-xl font-medium">Nook</span>
        </p>
        {state === "form" && (
          <form
            className="space-y-4"
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              const bad: typeof errors = {};
              if (password.length < 8) bad.password = t("login.errors.PASSWORD_TOO_SHORT");
              else if (password !== again) bad.again = t("reset.mismatch");
              setErrors(bad);
              if (bad.password || bad.again) return;
              setBusy(true);
              const r = await resetPassword({ newPassword: password, token: token! }).catch(() => null);
              setBusy(false);
              if (r && !r.error) return setDone(true);
              if (r?.error?.code === "INVALID_TOKEN") return setDead(true);
              setErrors({ form: t("reset.failed") });
            }}
          >
            <h1 className="text-center text-xl font-semibold">{t("reset.title")}</h1>
            {errors.form && <div className="rounded-lg border border-error-soft bg-error-soft p-3 text-sm text-error">{errors.form}</div>}
            <div>
              <Label htmlFor="reset-password" size="sm">
                {t("reset.password")}
              </Label>
              <PasswordInput
                id="reset-password"
                value={password}
                onChange={(e) => (setPassword(e.target.value), setErrors({}))}
                required
                autoComplete="new-password"
                autoFocus
                error={errors.password}
              />
            </div>
            <div>
              <Label htmlFor="reset-again" size="sm">
                {t("reset.confirm")}
              </Label>
              <PasswordInput id="reset-again" value={again} onChange={(e) => (setAgain(e.target.value), setErrors({}))} required autoComplete="new-password" error={errors.again} />
            </div>
            <Button type="submit" variant="primary" className="w-full" loading={busy}>
              {t("reset.save")}
            </Button>
          </form>
        )}
        {state !== "form" && (
          <div className="flex flex-col items-center gap-4 text-center" role="status">
            <IconTile size={40}>{state === "done" ? <CircleCheck /> : token ? <TriangleAlert /> : <KeyRound />}</IconTile>
            <p className="text-sm">{state === "done" ? t("reset.done") : t("reset.invalid")}</p>
            <Button variant={state === "done" ? "primary" : "secondary"} className="w-full" onClick={() => router.push("/?login=1")}>
              {state === "done" ? t("reset.signIn") : t("reset.again")}
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}
