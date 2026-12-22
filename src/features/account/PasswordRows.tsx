"use client";

import { useState } from "react";
import { Mail, KeyRound } from "lucide-react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Label, PasswordInput, toast } from "@yuhuanowo/yunui";
import { IconTile, SettingRow } from "@yuhuanowo/yunui/patterns";
import { useTranslations } from "next-intl";
import { changePassword, listAccounts, sendVerificationEmail, useSession } from "@/lib/auth/client";
import { useCached, writeCache } from "@/lib/cache";
import type { AuthStatus } from "./SignInForm";

type Acc = { providerId: string; accountId: string };

/**
 * The email address and the password of this account, as two rows in the account card.
 * Change the password (the current one, then a new one; other devices are signed out), or set a first one when the
 * account was made with Google or another provider and its address is confirmed. "Not confirmed, send again" exists
 * only where the server can send mail.
 */
export function PasswordRows({ status }: { status: AuthStatus }) {
  const t = useTranslations("account");
  const { data } = useSession();
  const { value: accounts } = useCached<Acc[]>("account.linked", () => listAccounts().then((r) => (r.error ? undefined : ((r.data ?? []) as Acc[]))));
  const [dialog, setDialog] = useState<"change" | "set" | null>(null);
  const [sending, setSending] = useState(false);
  const me = data?.user as { email: string; emailVerified?: boolean } | undefined;
  if (!me || !accounts) return null;
  const hasPassword = accounts.some((a) => a.providerId === "credential");
  const verified = me.emailVerified === true;
  return (
    <>
      {status.mail && (
        <SettingRow
          stack={false}
          title={
            <span className="flex items-center gap-2">
              <IconTile size={24}>
                <Mail />
              </IconTile>
              {t("pane.emailTitle")}
            </span>
          }
          description={verified ? t("pane.emailConfirmed", { email: me.email }) : t("pane.emailUnconfirmed", { email: me.email })}
          control={
            verified ? null : (
              <Button
                size="sm"
                variant="secondary"
                loading={sending}
                onClick={async () => {
                  setSending(true);
                  const r = await sendVerificationEmail({ email: me.email, callbackURL: "/" }).catch((e: Error) => ({ error: { message: e.message } }));
                  setSending(false);
                  if (r.error) return toast.error(t("pane.emailSendFailed"), r.error.message ?? "");
                  toast.success(t("pane.emailSent"), t("pane.emailSentDesc"));
                }}
              >
                {t("pane.emailSend")}
              </Button>
            )
          }
        />
      )}
      {status.email && (
        <SettingRow
          stack={false}
          title={
            <span className="flex items-center gap-2">
              <IconTile size={24}>
                <KeyRound />
              </IconTile>
              {t("pane.passwordTitle")}
            </span>
          }
          description={hasPassword ? t("pane.passwordOn") : verified ? t("pane.passwordOff") : t("pane.passwordNeedsEmail")}
          control={
            hasPassword ? (
              <Button size="sm" variant="secondary" onClick={() => setDialog("change")}>
                {t("pane.passwordChange")}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" disabled={!verified} onClick={() => setDialog("set")}>
                {t("pane.passwordSet")}
              </Button>
            )
          }
        />
      )}
      <PasswordDialog
        mode={dialog}
        email={me.email}
        onClose={() => setDialog(null)}
        onSaved={() => {
          writeCache("account.linked", accounts.some((a) => a.providerId === "credential") ? accounts : [...accounts, { providerId: "credential", accountId: "" }]);
          // the other devices are gone: the list of devices is read again
          writeCache("account.devices", undefined);
        }}
      />
    </>
  );
}

function PasswordDialog({ mode, email, onClose, onSaved }: { mode: "change" | "set" | null; email: string; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("account");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ current?: string; next?: string; again?: string }>({});
  const close = () => {
    setCurrent("");
    setNext("");
    setAgain("");
    setErrors({});
    onClose();
  };
  const change = mode === "change";
  return (
    <Dialog open={mode !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent closeLabel={t("login.close")}>
        <form
          className="space-y-4"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const bad: typeof errors = {};
            if (change && !current) bad.current = t("login.passwordRequired");
            if (next.length < 8) bad.next = t("login.errors.PASSWORD_TOO_SHORT");
            else if (next !== again) bad.again = t("pane.passwordMismatch");
            setErrors(bad);
            if (bad.current || bad.next || bad.again) return;
            setBusy(true);
            let failure: string | null = null;
            if (change) {
              const r = await changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true }).catch((x: Error) => ({ error: { code: "", message: x.message } }));
              if (r.error) failure = r.error.code === "INVALID_PASSWORD" ? "current" : (r.error.message ?? t("pane.passwordFailed"));
            } else {
              const r = await fetch("/api/account/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ newPassword: next }) }).catch(() => null);
              if (!r?.ok) failure = ((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? t("pane.passwordFailed");
            }
            setBusy(false);
            if (failure === "current") return setErrors({ current: t("pane.passwordWrong") });
            if (failure) return toast.error(t("pane.passwordFailed"), failure);
            onSaved();
            toast.success(change ? t("pane.passwordChanged") : t("pane.passwordWasSet"), change ? t("pane.passwordChangedDesc") : undefined);
            close();
          }}
        >
          <DialogHeader>
            <DialogTitle>{change ? t("pane.passwordChangeTitle") : t("pane.passwordSetTitle")}</DialogTitle>
            <DialogDescription>{change ? t("pane.passwordChangeDesc") : t("pane.passwordSetDesc", { email })}</DialogDescription>
          </DialogHeader>
          {change && (
            <div>
              <Label htmlFor="pw-current" size="sm">
                {t("pane.passwordCurrent")}
              </Label>
              <PasswordInput id="pw-current" value={current} onChange={(e) => (setCurrent(e.target.value), setErrors({}))} autoComplete="current-password" required error={errors.current} />
            </div>
          )}
          <div>
            <Label htmlFor="pw-new" size="sm">
              {t("pane.passwordNew")}
            </Label>
            <PasswordInput id="pw-new" value={next} onChange={(e) => (setNext(e.target.value), setErrors({}))} autoComplete="new-password" required error={errors.next} />
          </div>
          <div>
            <Label htmlFor="pw-again" size="sm">
              {t("pane.passwordRepeat")}
            </Label>
            <PasswordInput id="pw-again" value={again} onChange={(e) => (setAgain(e.target.value), setErrors({}))} autoComplete="new-password" required error={errors.again} />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={close}>
              {t("login.close")}
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              {t("pane.passwordSave")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
