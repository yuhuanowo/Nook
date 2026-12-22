"use client";

import { openLogin } from "@/features/room/store";
import { useEffect, useRef, useState } from "react";
import { KeyRound, LogIn, LogOut, ShieldCheck, Monitor, RefreshCw, Smartphone, UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, Input, toast, Skeleton } from "@yuhuanowo/yunui";
import { deleteUser, linkSocial, listAccounts, listSessions, revokeOtherSessions, signOut, unlinkAccount, updateUser, useSession } from "@/lib/auth/client";
import { forgetSyncState, pendingChanges, syncNow, useSyncStatus } from "@/lib/db/sync-client";
import { getOwner, wipeDevice } from "@/lib/db/owner";
import { useScenes } from "@/lib/scenes/store";
import { useRoomPrefs } from "./store";
import type { ProviderInfo } from "@/lib/auth/providers";
import { useAuthStatus } from "@/features/account/SignInForm";
import { BrandTile, IconTile, SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { ExportData } from "@/features/account/ExportData";
import { PasswordRows } from "@/features/account/PasswordRows";
import { ConnectedServices } from "@/features/account/ConnectedServices";
import { CalendarServices } from "@/features/account/CalendarServices";
import { useSessionUser } from "@/lib/auth/session-client";
import { useCached, writeCache } from "@/lib/cache";
import { useIsAdmin } from "@/features/account/useIsAdmin";
import { CompanionBehaviour, CompanionMemory, CompanionSkills, CompanionModels } from "@/features/agent/CompanionSettings";
import { CompanionKey } from "@/features/agent/CompanionKey";
import { CompanionReminders } from "@/features/agent/CompanionReminders";
import { CompanionUsage } from "@/features/agent/CompanionUsage";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";

/** Brand marks (single colour, follow the button's text colour). */
/** A sign-in method's mark in YunUI's rounded-square tile (a generic key for OpenID Connect). */
function ProviderIcon({ kind }: { kind: ProviderInfo["kind"] }) {
  return kind === "oidc" ? (
    <IconTile size={24}>
      <KeyRound />
    </IconTile>
  ) : (
    <BrandTile brand={kind} size={24} />
  );
}

/** Sign in / out. Lives in its own chunk so the Better Auth client never loads for people who don't open it. */
export function AccountPane() {
  const t = useTranslations("account");
  const { data, refetch, isPending } = useSession();
  const known = useSessionUser((s) => s.user);
  const knownLoaded = useSessionUser((s) => s.loaded);
  // who you were last time is shown at once (remembered), until Better Auth answers
  const user: SignedIn | null | undefined = isPending ? known : data?.user;
  const status = useAuthStatus();
  // never "not signed in" / "not open yet" first and the real thing a moment later:
  // only a first visit ever (nothing remembered yet) shows the shape of the page
  if (!status || (isPending && !knownLoaded))
    return (
      <div className="flex flex-col gap-3" aria-busy aria-label={t("pane.loading")}>
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
      </div>
    );
  const after = async () => {
    await refetch?.();
    await useSessionUser.getState().refresh();
  };

  if (status && !status.enabled && !user)
    return (
      <EmptyState
        icon={
          <IconTile size={36}>
            <UserRound />
          </IconTile>
        }
        title={t("pane.closedTitle")}
        description={t("pane.closedDesc")}
      />
    );

  // one page, one order: who you are → this account across devices → what's linked → what's kept → leaving
  return (
    <>
      {user ? (
        <>
          <Profile user={user} onSaved={after} userId={user.id} />
          {/* this account across devices: one card, a row each */}
          <SettingsGroup title={t("pane.thisAccount")}>
            <SyncState userId={user.id} />
            {status && <LinkedAccounts providers={status.providers} />}
            {status && <PasswordRows status={status} />}
            <Devices />
          </SettingsGroup>
        </>
      ) : (
        <>
          <LocalName />
          {status?.enabled && (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-muted/30 p-4 max-sm:flex-col max-sm:items-stretch">
              <UserRound className="size-5 shrink-0 text-muted-foreground max-sm:hidden" aria-hidden />
              <p className="flex-1 text-sm text-muted-foreground">{t("pane.pitch")}</p>
              <Button variant="primary" onClick={openLogin}>
                <LogIn className="size-4" />
                {t("pane.signIn")}
              </Button>
            </div>
          )}
        </>
      )}
      <ConnectedServices />
      {user && <CalendarServices userId={user.id} />}
      <CompanionBehaviour />
      {user && <CompanionReminders />}
      {user && <CompanionKey />}
      {user && <CompanionUsage />}
      {user && <CompanionModels />}
      {user && <CompanionMemory />}
      {user && <CompanionSkills />}
      <SettingsGroup title={t("pane.dataTitle")}>
        <ExportData signedIn={!!user} />
      </SettingsGroup>
      <DangerZone signedIn={!!user} onDone={after} />
      {!user && status?.callbackBase && status.missing && status.missing.length > 0 && <OAuthSetup missing={status.missing} base={status.callbackBase} />}
    </>
  );
}

/** Signed out, you still have a name: the one people in a study room see. Signing in makes it the account's. */
function LocalName() {
  const t = useTranslations("account");
  const name = useRoomPrefs((s) => s.name);
  return (
    <SettingsGroup title={t("pane.yourName")} footer={t("pane.yourNameFooter")}>
      <div className="py-4">
        <Input value={name} onChange={(e) => useRoomPrefs.getState().set({ name: e.target.value.slice(0, 24) })} aria-label={t("pane.yourName")} maxLength={24} className="max-w-xs" />
      </div>
    </SettingsGroup>
  );
}

/** an outlined button in the danger colour: reads as destructive before the confirming second press fills it */
const DANGER_QUIET = "border-destructive/40 text-destructive hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive";

/** Everything that can't be undone, in one box at the bottom. */
function DangerZone({ signedIn, onDone }: { signedIn: boolean; onDone: () => Promise<void> }) {
  const t = useTranslations("account");
  return (
    <SettingsGroup title={t("pane.danger")}>
      <ClearData />
      {signedIn && <DeleteAccount onDone={onDone} />}
    </SettingsGroup>
  );
}

/** Wipe everything this browser keeps (tasks, records, settings, alarms, music links, Spotify link). */
function ClearData() {
  const t = useTranslations("account");
  const [sure, setSure] = useState(false);
  return (
    <SettingRow
      stack={false}
      title={t("pane.wipe")}
      description={t("pane.wipeDesc")}
      control={
        <Button
          aria-label={sure ? t("pane.wipeSure") : t("pane.wipe")}
          variant={sure ? "destructive" : "secondary"}
          size="sm"
          className={sure ? undefined : DANGER_QUIET}
          onClick={async () => {
            if (!sure) return setSure(true);
            await wipeDevice(getOwner());
            location.reload();
          }}
        >
          {sure ? t("pane.wipeConfirm") : t("pane.wipeButton")}
        </Button>
      }
    />
  );
}

/** Which sign-in methods are attached to this account; attach more so any of them gets you in. */
function LinkedAccounts({ providers }: { providers: ProviderInfo[] }) {
  const t = useTranslations("account");
  type Acc = { providerId: string; accountId: string };
  const { value: accounts } = useCached<Acc[]>("account.linked", () => listAccounts().then((r) => (r.error ? undefined : ((r.data ?? []) as Acc[]))));
  const setAccounts = (l: Acc[]) => writeCache("account.linked", l);
  const linked = accounts?.map((a) => a.providerId) ?? null;
  if (!linked || providers.length === 0) return null;
  return (
    <>
      {providers.map((p) => {
        const on = linked.includes(p.id);
        return (
          <SettingRow
            stack={false}
            key={p.id}
            title={
              <span className="flex items-center gap-2">
                <ProviderIcon kind={p.kind} />
                {t("pane.signInWith", { name: p.name })}
              </span>
            }
            description={on ? t("pane.linked") : t("pane.linkHint")}
            control={
              on ? (
                linked.length > 1 ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const acc = accounts!.find((a) => a.providerId === p.id)!;
                      const r = await unlinkAccount({
                        accountId: acc.accountId,
                      });
                      if (r.error) return toast.error(t("pane.unlinkFailed"), r.error.message ?? "");
                      setAccounts(accounts!.filter((a) => a.providerId !== p.id));
                    }}
                  >
                    {t("pane.unlink")}
                  </Button>
                ) : null
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const r = await linkSocial({
                      provider: p.id,
                      callbackURL: location.pathname,
                      errorCallbackURL: location.pathname,
                    }).catch((e: Error) => ({ error: e }));
                    if (r && "error" in r && r.error) toast.error(t("pane.linkFailed"), r.error.message ?? t("pane.tryLater"));
                  }}
                >
                  {t("pane.link")}
                </Button>
              )
            }
          />
        );
      })}
    </>
  );
}

/** Everything the companion keeps about you, each line erasable. */
interface SignedIn {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

/** Who you are here: picture from the provider, the name others see in rooms (edit it in place), sign out. */
function Profile({ user, onSaved, userId }: { user: SignedIn; onSaved: () => Promise<void>; userId: string }) {
  const t = useTranslations("account");
  const out = useSignOut(userId);
  const [name, setName] = useState(user.name ?? "");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const dirty = name.trim() !== (user.name ?? "") && name.trim().length > 0;
  const save = async () => {
    // Enter saves, and the field going inactive while it does blurs it, which asked to save once more
    if (!dirty || saving.current) return;
    saving.current = true;
    setBusy(true);
    const r = await updateUser({ name: name.trim() });
    setBusy(false);
    saving.current = false;
    if (r.error) return toast.error(t("pane.renameFailed"), r.error.message ?? "");
    // the same name in study rooms
    useRoomPrefs.getState().set({ name: name.trim().slice(0, 24) });
    toast.success(t("pane.renamed"));
    await onSaved();
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-border bg-muted/30 p-4">
      <Avatar className="size-12 shrink-0">
        {user.image && <AvatarImage src={user.image} alt="" />}
        <AvatarFallback>{(user.name || user.email || "?").slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <form
        className="min-w-0 flex-1 basis-32"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {/* reads as the name; it's a field the moment you click it */}
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void save()}
          aria-label={t("pane.nameLabel")}
          title={t("pane.nameHint")}
          maxLength={40}
          disabled={busy}
          className="-mx-1.5 h-8 w-full max-w-xs rounded-md border-transparent bg-transparent px-1.5 text-base font-semibold shadow-none hover:bg-muted focus:bg-muted"
        />
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </form>
      <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-end">
        <AdminLink />
        <Button size="sm" variant="secondary" loading={out.busy} title={t("pane.signOutHint")} onClick={() => void out.start()}>
          <LogOut className="size-4" />
          {t("pane.signOut")}
        </Button>
      </div>
      <Dialog open={out.unsaved !== null} onOpenChange={(o) => !o && out.cancel()}>
        <DialogContent closeLabel={t("login.close")}>
          <DialogHeader>
            <DialogTitle>{t("pane.signOutUnsavedTitle")}</DialogTitle>
            <DialogDescription>
              {out.unsaved
                ? out.unsaved.scenes && out.unsaved.changes
                  ? t("pane.signOutUnsavedBoth", out.unsaved)
                  : out.unsaved.scenes
                    ? t("pane.signOutUnsavedScenes", { scenes: out.unsaved.scenes })
                    : t("pane.signOutUnsaved", { n: out.unsaved.changes })
                : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={out.cancel}>
              {t("pane.signOutKeep")}
            </Button>
            <Button variant="destructive" onClick={() => void out.finish()}>
              {t("pane.signOutDiscard")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Sign out: first push what is pending; if that can't be done, say how much would be lost and
 * ask. Then end the session, wipe this device and reload into an empty anonymous room.
 */
function useSignOut(userId: string) {
  const t = useTranslations("account");
  const [busy, setBusy] = useState(false);
  const [unsaved, setUnsaved] = useState<{ changes: number; scenes: number } | null>(null);
  const finish = async () => {
    setBusy(true);
    const r = await signOut().catch((e: Error) => ({ error: e }));
    if (r && "error" in r && r.error) {
      setBusy(false);
      setUnsaved(null);
      return toast.error(t("pane.signOutFailed"), t("pane.signOutFailedDesc"));
    }
    await wipeDevice(null);
    location.reload();
  };
  return {
    busy,
    unsaved,
    cancel: () => setUnsaved(null),
    finish,
    start: async () => {
      setBusy(true);
      // a picture or a video can take a while to go up: say so
      const saving = toast.loading(t("pane.signOutSaving"));
      try {
        // offline there is nothing to try: go straight to counting what would be lost. A failed or stuck upload must
        // not keep the question from being asked either.
        if (navigator.onLine)
          await Promise.all([
            syncNow(userId).catch(() => {}),
            useScenes
              .getState()
              .sync()
              .catch(() => {}),
          ]);
        const left = await pendingChanges().catch(() => ({ changes: 0, scenes: 0 }));
        if (left.changes + left.scenes > 0) {
          setBusy(false);
          return setUnsaved(left);
        }
      } finally {
        toast.dismiss(saving);
      }
      await finish();
    },
  };
}

/** The way into /admin, only for admins (the server decides). */
function AdminLink() {
  const t = useTranslations("account");
  if (!useIsAdmin()) return null;
  return (
    <Button size="sm" variant="ghost" onClick={() => window.open("/admin", "_self")}>
      <ShieldCheck className="size-4" />
      {t("pane.admin")}
    </Button>
  );
}

function ago(at: number) {
  const t = tr("account");
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 10) return t("pane.justNow");
  if (s < 60) return t("pane.secondsAgo", { n: s });
  if (s < 3600) return t("pane.minutesAgo", { n: Math.round(s / 60) });
  return t("pane.hoursAgo", { n: Math.round(s / 3600) });
}

/** Sync is automatic; this says when it last happened and lets you push now. */
function SyncState({ userId }: { userId: string }) {
  const t = useTranslations("account");
  const { at, error, busy } = useSyncStatus();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <SettingRow
      stack={false}
      title={t("pane.sync")}
      description={
        <span className={error ? "text-danger" : undefined}>{busy ? t("pane.syncing") : error ? t("pane.syncFailed", { error }) : at ? t("pane.synced", { ago: ago(at) }) : t("pane.syncAuto")}</span>
      }
      control={
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void syncNow(userId).catch(() => {})}>
          <RefreshCw className={busy ? "size-3.5 animate-spin" : "size-3.5"} />
          {t("pane.syncNow")}
        </Button>
      }
    />
  );
}

interface DeviceSession {
  id: string;
  token: string;
  userAgent?: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

function describeAgent(ua: string | null | undefined) {
  const t = tr("account");
  if (!ua) return { name: t("pane.unknownDevice"), phone: false };
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  // say what is known: never a row of "device" / "browser" placeholders around the gap
  const name = os && browser ? t("pane.deviceName", { os, browser }) : (os ?? browser ?? t("pane.unknownDevice"));
  return { name, phone: /iPhone|Android/.test(ua) };
}

/** How many devices show before "Show all": this one, then the latest few. */
const DEVICES_SHOWN = 4;

/** Where you're signed in; sign the others out if a device is lost or shared. */
function Devices() {
  const t = useTranslations("account");
  const { data } = useSession();
  const current = data?.session?.token;
  const [all, setAll] = useState(false);
  const { value: list, refresh: load } = useCached<DeviceSession[]>("account.devices", () =>
    listSessions().then((r) => (r.error ? undefined : ((r.data ?? []) as DeviceSession[]).slice().sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)))),
  );
  if (!list || list.length === 0) return null;
  // this device first, then the most recent
  const ordered = [...list.filter((d) => d.token === current), ...list.filter((d) => d.token !== current)];
  const shown = all ? ordered : ordered.slice(0, DEVICES_SHOWN);
  return (
    <div className="border-b border-border py-3 last:border-0">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-medium">
          {t("pane.devices")} <span className="font-normal text-(--text-tertiary)">· {list.length}</span>
        </div>
        {list.length > 1 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              const r = await revokeOtherSessions();
              if (r.error) return toast.error(t("pane.signOutOthersFailed"), r.error.message ?? "");
              toast.success(t("pane.signedOutOthers"));
              void load();
            }}
          >
            {t("pane.signOutOthers")}
          </Button>
        )}
      </div>
      <ul className="mt-2.5 flex flex-col gap-2">
        {shown.map((d) => {
          const a = describeAgent(d.userAgent);
          return (
            <li key={d.id} className="flex items-center gap-2.5 text-xs text-muted-foreground">
              <IconTile size={24}>{a.phone ? <Smartphone /> : <Monitor />}</IconTile>
              <span className="min-w-0 truncate text-sm text-foreground">{a.name}</span>
              <span className="shrink-0 text-(--text-tertiary)">· {d.token === current ? t("pane.thisDevice") : ago(+new Date(d.updatedAt))}</span>
            </li>
          );
        })}
      </ul>
      {list.length > DEVICES_SHOWN && (
        <Button size="sm" variant="ghost" className="mt-1.5 -ml-2 h-7 px-2 text-xs" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? t("pane.devicesFewer") : t("pane.devicesAll", { n: list.length })}
        </Button>
      )}
    </div>
  );
}

/** Leaving: the account and everything synced under it are deleted; this device keeps its own copy. */
function DeleteAccount({ onDone }: { onDone: () => Promise<void> }) {
  const t = useTranslations("account");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <SettingRow
      stack={false}
      title={t("pane.delete")}
      description={t("pane.deleteDesc")}
      control={
        <Button
          aria-label={sure ? t("pane.deleteSure") : t("pane.delete")}
          size="sm"
          variant={sure ? "destructive" : "secondary"}
          className={sure ? undefined : DANGER_QUIET}
          loading={busy}
          onClick={async () => {
            if (!sure) return setSure(true);
            setBusy(true);
            const r = await deleteUser({});
            setBusy(false);
            if (r.error) return toast.error(t("pane.deleteFailed"), r.error.message ?? t("pane.deleteRelogin"));
            forgetSyncState();
            toast.success(t("pane.deleted"));
            await onDone();
          }}
        >
          {sure ? t("pane.deleteConfirm") : t("pane.deleteButton")}
        </Button>
      }
    />
  );
}

const SETUP: Record<string, { where: string; url: string; env: string }> = {
  github: {
    where: "GitHub → Settings → Developer settings → OAuth Apps → New OAuth App",
    url: "https://github.com/settings/applications/new",
    env: "GITHUB",
  },
  google: {
    where: "Google Cloud Console → APIs & Services → Credentials → OAuth client ID（Web application）",
    url: "https://console.cloud.google.com/apis/credentials",
    env: "GOOGLE",
  },
  discord: {
    where: "Discord Developer Portal → New Application → OAuth2 → Redirects",
    url: "https://discord.com/developers/applications",
    env: "DISCORD",
  },
};

/** Development only: exactly what to create for each missing provider, and where to put it. i18n: keep-block (only on localhost) */
function OAuthSetup({ missing, base }: { missing: ProviderInfo[]; base: string }) {
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-border p-4 text-xs leading-relaxed text-muted-foreground">
      <p className="text-sm text-foreground">開發用：怎麼打開第三方登入</p>
      <p>
        每個登入方式都要你在該網站建一個 OAuth App，把 Client ID 和 Secret 放進 <code>.env.local</code>，重開 dev server 就會出現。
      </p>
      <ol className="list-decimal space-y-2.5 pl-4">
        {missing.map((p) => {
          const s = SETUP[p.id];
          if (!s) return null;
          return (
            <li key={p.id}>
              <a href={s.url} target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-2">
                {p.name}
              </a>
              ：{s.where}
              <br />
              回呼網址（Callback / Redirect URL）：
              <code className="break-all text-foreground select-all">{`${base}/${p.id}`}</code>
              <br />
              <code className="select-all">{`${s.env}_CLIENT_ID=…`}</code>、<code className="select-all">{`${s.env}_CLIENT_SECRET=…`}</code>
            </li>
          );
        })}
      </ol>
      <p>GitHub 最快（不用審核）。正式站上的回呼網址把網域換成 study.yuhuanstudio.com。</p>
    </div>
  );
}
