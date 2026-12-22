"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, RefreshCw } from "lucide-react";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
  PasswordInput,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toast,
} from "@yuhuanowo/yunui";
import { BRAND_ICONS, ConnectedAccountRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { linkSocial } from "@/lib/auth/client";
import { runCalendarSync } from "@/lib/calendar/client";
import { refreshCache, useCacheValue } from "@/lib/cache";
import { useTranslations } from "next-intl";
import { useIsAdmin } from "./useIsAdmin";
import { tr } from "@/i18n/translator";

const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";

interface LinkInfo {
  id: string;
  provider: "google" | "caldav";
  label: string;
  syncExams: boolean;
  syncTasks: boolean;
  lastSyncAt: number | null;
  lastError: string | null;
  /** Google: where Nook writes, which calendars it shows, and whether it's one of the person's own */
  calendarId?: string;
  read?: string[];
  own?: boolean;
}
interface GCal {
  id: string;
  name: string;
  primary: boolean;
  writable: boolean;
  color?: string;
}
interface State {
  google: { configured: boolean; linked: boolean; calendarScope: boolean };
  links: LinkInfo[];
}

const ago = (at: number) => {
  const t = tr("services");
  const m = Math.round((Date.now() - at) / 60_000);
  return m < 1 ? t("cal.justNow") : m < 60 ? t("cal.minutesAgo", { n: m }) : m < 1440 ? t("cal.hoursAgo", { n: Math.round(m / 60) }) : t("cal.daysAgo", { n: Math.round(m / 1440) });
};

async function api<T>(body: unknown): Promise<T> {
  const r = await fetch("/api/calendar", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || tr("services")("cal.failed", { status: r.status }));
  return j as T;
}

/**
 * 設定 → 帳號 → 行事曆: connect Google Calendar or any CalDAV calendar (iCloud,
 * Fastmail, Nextcloud…). Exams and planned tasks go there; edits and deletions
 * made in the calendar come back.
 */
export function CalendarServices({ userId }: { userId: string }) {
  const t = useTranslations("services");
  const admin = useIsAdmin();
  // what's linked, remembered: the row is there at once, refreshed in the background
  const st = useCacheValue<State>("calendar.links") ?? null;
  const [busy, setBusy] = useState<string | null>(null);
  const [caldav, setCaldav] = useState<null | "icloud" | "other">(null);

  const [rev, setRev] = useState(0);
  const load = useCallback(() => setRev((n) => n + 1), []);
  useEffect(() => {
    void refreshCache<State>("calendar.links", () => fetch("/api/calendar").then((r) => (r.ok ? (r.json() as Promise<State>) : undefined)), 0, true);
  }, [rev]);

  // back from Google's consent screen with the calendar permission: make the link
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const back = q.get("calendar");
    if (back !== "google" && back !== "error") return;
    const err = q.get("error");
    q.delete("calendar");
    q.delete("error");
    history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : ""));
    if (back === "error") {
      // Google or the sign-in step said no: say so here, not on a bare error page
      toast.error(
        t("cal.googleFailed"),
        err === "state_mismatch" || err === "please_restart_the_process" ? t("cal.expired") : err === "access_denied" ? t("cal.cancelled") : (err ?? t("cal.tryAgain")),
      );
      return;
    }
    void api<{ id: string }>({ action: "google-connect" })
      .then(async () => {
        toast.success(t("cal.googleLinked"), t("cal.googleLinkedBody"));
        await runCalendarSync(userId);
      })
      .catch((e) => toast.error(t("cal.googleFailed"), (e as Error).message))
      .finally(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t reads the language when called
  }, [load, userId]);

  const syncAll = async () => {
    setBusy("sync");
    const j = await runCalendarSync(userId);
    setBusy(null);
    const bad = j?.results?.find((x) => !x.ok);
    if (!j || bad) toast.error(t("cal.syncFailed"), bad?.error ?? t("cal.tryAgain"));
    else toast.success(t("cal.synced"));
    void load();
  };
  const connectGoogle = async () => {
    setBusy("google");
    // Google already granted the calendar: make the link now, no trip to Google
    if (st?.google.calendarScope) {
      try {
        await api<{ id: string }>({ action: "google-connect" });
        toast.success(t("cal.googleLinked"), t("cal.googleLinkedBody"));
        await runCalendarSync(userId);
      } catch (e) {
        toast.error(t("cal.googleFailed"), (e as Error).message);
      }
      setBusy(null);
      return load();
    }
    await linkSocial({
      provider: "google",
      scopes: [GOOGLE_CALENDAR_SCOPE],
      callbackURL: "/?calendar=google",
      errorCallbackURL: "/?calendar=error",
    });
  };

  if (!st) return null;
  return (
    <>
      <SettingsGroup
        title={t("cal.title")}
        action={
          st.links.length > 0 ? (
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={syncAll} disabled={busy === "sync"}>
              <RefreshCw className={busy === "sync" ? "size-3.5 animate-spin" : "size-3.5"} />
              {t("cal.sync")}
            </Button>
          ) : undefined
        }
        footer={
          <>
            {t("cal.footer")}
            {!st.google.configured && (admin ? t("cal.footerNoGoogle") : t("cal.footerNoGoogleUser"))}
          </>
        }
      >
        <div className="flex flex-col">
          {st.links.map((l) => (
            <div key={l.id} className="border-b border-border">
              <ConnectedAccountRow
                className="rounded-none border-0 bg-transparent px-0"
                icon={l.provider === "google" ? BRAND_ICONS.googleCalendar.mark : l.label.startsWith("iCloud") ? BRAND_ICONS.icloud.mark : <CalendarDays />}
                name={l.label}
                detail={l.lastError ? <span className="text-destructive">{l.lastError}</span> : l.lastSyncAt ? t("cal.lastSync", { ago: ago(l.lastSyncAt) }) : t("cal.neverSynced")}
                onUnlink={async () => {
                  try {
                    await api({ action: "delete", id: l.id });
                    toast.info(t("cal.unlinked"), t("cal.unlinkedBody"));
                  } catch (e) {
                    toast.error(t("cal.saveFailed"), (e as Error).message);
                  }
                  void load();
                }}
                unlinkLabel={t("unlink")}
              />
              <div className="flex flex-wrap gap-5 pb-3 pl-12 text-sm">
                {(
                  [
                    ["syncExams", t("cal.exams")],
                    ["syncTasks", t("cal.tasks")],
                  ] as const
                ).map(([k, name]) => (
                  <label key={k} className="flex items-center gap-2">
                    <Switch
                      label={t("cal.syncWhat", { what: name })}
                      checked={l[k]}
                      onCheckedChange={async (v) => {
                        await api({ action: "update", id: l.id, [k]: v }).catch((e) => toast.error(t("cal.saveFailed"), (e as Error).message));
                        await load();
                      }}
                    />
                    {name}
                  </label>
                ))}
              </div>
              {l.provider === "google" && <GoogleCalendars link={l} onChanged={load} userId={userId} />}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 py-3">
          {/* not set up on this site: only the admin sees the (inert) button, with the reason; everyone else just reads the line below */}
          {!st.links.some((l) => l.provider === "google") && (st.google.configured || admin) && (
            <Button variant="secondary" onClick={connectGoogle} disabled={!st.google.configured || busy === "google"} title={st.google.configured ? undefined : t("cal.noGoogle")}>
              {BRAND_ICONS.googleCalendar.mark}
              {t("cal.linkGoogle")}
            </Button>
          )}
          <Button variant="secondary" onClick={() => setCaldav("icloud")}>
            {BRAND_ICONS.icloud.mark}
            {t("cal.linkIcloud")}
          </Button>
          <Button variant="secondary" onClick={() => setCaldav("other")}>
            <CalendarDays />
            {t("cal.otherCaldav")}
          </Button>
        </div>
      </SettingsGroup>

      <CalDavDialog
        kind={caldav}
        onClose={() => setCaldav(null)}
        onDone={async () => {
          setCaldav(null);
          await load();
          const j = await runCalendarSync(userId);
          const bad = j?.results?.find((x) => !x.ok);
          if (!j || bad) toast.error(t("cal.firstSyncFailed"), bad?.error ?? t("cal.tryAgain"));
          else toast.success(t("cal.linked"), t("cal.linkedBody"));
          void load();
        }}
      />
    </>
  );
}

/** Account → calendars → pick one (or make "窩 Nook"). */
function CalDavDialog({ kind, onClose, onDone }: { kind: null | "icloud" | "other"; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("services");
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" closeLabel={t("cal.close")}>
        {kind && <CalDavForm key={kind} kind={kind} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function CalDavForm({ kind, onDone }: { kind: "icloud" | "other"; onDone: () => void }) {
  const t = useTranslations("services");
  const [serverUrl, setServerUrl] = useState(kind === "icloud" ? "https://caldav.icloud.com" : "");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [cals, setCals] = useState<{ url: string; name: string }[] | null>(null);
  const [pick, setPick] = useState("new");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const creds = { serverUrl, username, password };
  const next = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ calendars: { url: string; name: string }[] }>({
        action: "caldav-calendars",
        ...creds,
      });
      setCals(r.calendars);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  const connect = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api({
        action: "caldav-connect",
        ...creds,
        calendarUrl: pick,
        calendarName: cals?.find((c) => c.url === pick)?.name,
      });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <>
      <DialogTitle>{kind === "icloud" ? t("cal.icloudTitle") : t("cal.caldavTitle")}</DialogTitle>
      <DialogDescription>
        {kind === "icloud" ? (
          <>
            {t("cal.icloudHow1")}{" "}
            <a className="underline" href="https://account.apple.com/account/manage" target="_blank" rel="noreferrer">
              account.apple.com
            </a>{" "}
            {t("cal.icloudHow2")}
          </>
        ) : (
          t("cal.caldavHow")
        )}
      </DialogDescription>
      {!cals ? (
        <form
          className="mt-2 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void next();
          }}
        >
          {kind === "other" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cd-url">{t("cal.server")}</Label>
              <Input id="cd-url" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="https://…" inputMode="url" autoComplete="url" required />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cd-user">{kind === "icloud" ? "Apple ID" : t("cal.username")}</Label>
            <Input id="cd-user" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cd-pass">{kind === "icloud" ? t("cal.appPassword") : t("cal.password")}</Label>
            <PasswordInput id="cd-pass" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <p className="text-xs text-muted-foreground">{t("cal.passwordNote")}</p>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? t("cal.connecting") : t("cal.next")}
          </Button>
        </form>
      ) : (
        <div className="mt-2 flex flex-col gap-3">
          <Label>{t("cal.which")}</Label>
          <RadioGroup value={pick} onValueChange={setPick} className="flex max-h-60 flex-col gap-2 overflow-y-auto">
            <label className="flex items-center gap-2.5 text-sm">
              <RadioGroupItem value="new" id="cal-new" />
              {t("cal.newNook")}
            </label>
            {cals.map((c) => (
              <label key={c.url} className="flex items-center gap-2.5 text-sm">
                <RadioGroupItem value={c.url} />
                {c.name}
              </label>
            ))}
          </RadioGroup>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCals(null)}>
              {t("cal.back")}
            </Button>
            <Button variant="primary" onClick={connect} disabled={busy}>
              {busy ? t("cal.linking") : t("cal.link")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Google: which of your own calendars Nook writes into (only its own entries, marked), and which ones
 * it shows in the room (read only). No calendar is made for you; the old "窩 Nook" one can be deleted.
 */
function GoogleCalendars({ link, onChanged, userId }: { link: LinkInfo; onChanged: () => void; userId: string }) {
  const t = useTranslations("services");
  const [cals, setCals] = useState<GCal[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    api<{ calendars: GCal[] }>({ action: "google-calendars" })
      .then((r) => alive && setCals(r.calendars))
      .catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, [link.calendarId]);
  if (err) return <p className="pb-3 pl-12 text-xs text-destructive">{err}</p>;
  if (!cals) return <p className="pb-3 pl-12 text-xs text-muted-foreground">{t("cal.loading")}</p>;

  const read = new Set(link.read ?? []);
  const save = async (calendarId: string, next: string[]) => {
    setSaving(true);
    try {
      await api({ action: "google-set", calendarId, read: next });
      if (calendarId !== link.calendarId) {
        await runCalendarSync(userId);
        toast.success(t("cal.moved"), t("cal.movedBody"));
      }
    } catch (e) {
      toast.error(t("cal.saveFailed"), (e as Error).message);
    }
    setSaving(false);
    onChanged();
  };
  const nameOf = (c: GCal) => (c.primary ? t("cal.primary", { name: c.name }) : c.name);
  const oldNook = cals.find((c) => c.name === "窩 Nook" && !c.primary && c.id !== link.calendarId); // i18n: keep (the calendar's real name)

  return (
    <div className="space-y-3 pb-4 pl-12 text-sm">
      {!link.own && <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{t("cal.oldNookNote")}</p>}
      <div className="flex items-center gap-3">
        <span className="w-24 shrink-0 text-muted-foreground">{t("cal.writeTo")}</span>
        <Select value={link.calendarId} onValueChange={(v) => void save(v, [...read])} disabled={saving}>
          <SelectTrigger className="h-8 min-w-0 flex-1" aria-label={t("cal.writeToLabel")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {cals
              .filter((c) => c.writable)
              .map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {nameOf(c)}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <p className="-mt-1 pl-[6.75rem] text-xs text-muted-foreground">{t("cal.writeNote")}</p>
      <div className="flex items-start gap-3">
        <span className="w-24 shrink-0 pt-0.5 text-muted-foreground">{t("cal.show")}</span>
        <ul className="min-w-0 flex-1 space-y-1.5">
          {/* the old Nook-made calendar only holds Nook's own entries: nothing to show from it */}
          {cals
            .filter((c) => c.name !== "窩 Nook") // i18n: keep (the calendar's real name)
            .map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <Checkbox
                  aria-label={t("cal.showOne", { name: c.name })}
                  checked={read.has(c.id)}
                  disabled={saving}
                  onCheckedChange={(v) => void save(link.calendarId!, v ? [...read, c.id] : [...read].filter((x) => x !== c.id))}
                />
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color ?? "var(--muted-foreground)" }} aria-hidden />
                <span className="truncate">{nameOf(c)}</span>
              </li>
            ))}
        </ul>
      </div>
      {oldNook && (
        <div className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
          <span className="flex-1">{t("cal.oldNook")}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              try {
                await api({ action: "google-delete-nook-calendar", calendarId: oldNook.id });
                toast.success(t("cal.oldNookDeleted"));
                onChanged();
              } catch (e) {
                toast.error(t("cal.deleteFailed"), (e as Error).message);
              }
            }}
          >
            {t("cal.deleteIt")}
          </Button>
        </div>
      )}
    </div>
  );
}
