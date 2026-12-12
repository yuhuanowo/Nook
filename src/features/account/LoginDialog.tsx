"use client";

import { Dialog, DialogContent, DialogTitle } from "@yuhuanowo/yunui";
import { useRoomUi } from "@/features/room/store";
import { useSessionUser } from "@/lib/auth/session-client";
import { SignInForm, useAuthStatus } from "./SignInForm";

/** Open the sign-in panel from anywhere (toolbar, settings, companion, ⌘K). */
export const openLogin = () => useRoomUi.setState({ login: true, settings: false, panel: null, palette: false });

/**
 * Sign in / sign up as a panel over the room — the room stays behind it, and
 * you're back where you were once you're in. Same form and layout as YunUI's
 * AuthShell card (Yunxin's login).
 */
export function LoginDialog() {
  const open = useRoomUi((s) => s.login);
  const status = useAuthStatus();
  const close = () => useRoomUi.setState({ login: false });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        closeLabel="關閉"
        aria-describedby={undefined}
        // not the ✕ (it lit up with a focus ring when the form wasn't there yet): the email field on a
        // desktop, the dialog itself on a touch screen (no keyboard popping up before you choose)
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const box = e.currentTarget as HTMLElement | null;
          const touch = matchMedia("(pointer: coarse)").matches;
          requestAnimationFrame(() => ((!touch && box?.querySelector<HTMLInputElement>("input[type=email]")) || box)?.focus());
        }}
        className="max-w-sm p-6 outline-none focus-visible:outline-none focus-visible:ring-0"
      >
        <DialogTitle className="sr-only">登入或註冊</DialogTitle>
        <p className="mb-6 flex items-baseline justify-center gap-1.5 text-lg font-semibold">
          窩<span className="font-clock-pixel text-xl font-medium">Nook</span>
        </p>
        {status ? (
          <SignInForm
            status={status}
            callbackURL={typeof location === "undefined" ? "/" : location.pathname}
            onDone={async () => {
              await useSessionUser.getState().refresh();
              close();
            }}
          />
        ) : (
          <div className="h-72" />
        )}
        <p className="mt-6 text-center text-xs text-muted-foreground">不登入也能用：任務和紀錄會存在這台裝置。</p>
      </DialogContent>
    </Dialog>
  );
}
