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
import { ConnectedAccountRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { linkSocial } from "@/lib/auth/client";
import { runCalendarSync } from "@/lib/calendar/client";
import { refreshCache, useCacheValue } from "@/lib/cache";

export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";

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

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
    <path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.8h3.6c2.1-1.9 3.2-4.8 3.2-8.1Z" />
    <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23Z" />
    <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10l3.7-2.9Z" />
    <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4Z" />
  </svg>
);

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 1 ? "剛剛" : m < 60 ? `${m} 分鐘前` : m < 1440 ? `${Math.round(m / 60)} 小時前` : `${Math.round(m / 1440)} 天前`;
};

async function api<T>(body: unknown): Promise<T> {
  const r = await fetch("/api/calendar", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `失敗（${r.status}）`);
  return j as T;
}

/**
 * 設定 → 帳號 → 行事曆: connect Google Calendar or any CalDAV calendar (iCloud,
 * Fastmail, Nextcloud…). Exams and planned tasks go there; edits and deletions
 * made in the calendar come back.
 */
export function CalendarServices({ userId }: { userId: string }) {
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
        "沒有連上 Google 行事曆",
        err === "state_mismatch" || err === "please_restart_the_process"
          ? "授權過期或重複了，請再按一次「連結」。"
          : err === "access_denied"
            ? "你在 Google 那邊取消了授權。"
            : (err ?? "請再試一次。"),
      );
      return;
    }
    void api<{ id: string }>({ action: "google-connect" })
      .then(async () => {
        toast.success("已連結 Google 行事曆", "考試和排了日期的任務會出現在「窩 Nook」行事曆。");
        await runCalendarSync(userId);
      })
      .catch((e) => toast.error("沒有連上 Google 行事曆", (e as Error).message))
      .finally(load);
  }, [load, userId]);

  const syncAll = async () => {
    setBusy("sync");
    const j = await runCalendarSync(userId);
    setBusy(null);
    const bad = j?.results?.find((x) => !x.ok);
    if (bad) toast.error("同步沒有完成", bad.error);
    else toast.success("行事曆已同步");
    void load();
  };
  const connectGoogle = async () => {
    setBusy("google");
    // Google already granted the calendar: make the link now, no trip to Google
    if (st?.google.calendarScope) {
      try {
        await api<{ id: string }>({ action: "google-connect" });
        toast.success("已連結 Google 行事曆", "考試和排了日期的任務會出現在「窩 Nook」行事曆。");
        await runCalendarSync(userId);
      } catch (e) {
        toast.error("沒有連上 Google 行事曆", (e as Error).message);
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
        title="行事曆"
        action={
          st.links.length > 0 ? (
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={syncAll} disabled={busy === "sync"}>
              <RefreshCw className={busy === "sync" ? "size-3.5 animate-spin" : "size-3.5"} />
              同步行事曆
            </Button>
          ) : undefined
        }
        footer={
          <>
            考試和排了日期的任務會出現在你的行事曆；在行事曆裡改時間、打勾（標題前加 ✓）、刪除，也會改回窩 Nook。
            {!st.google.configured && " Google 行事曆要等網站管理者設定 Google 登入（GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET）才能用。"}
          </>
        }
      >
        <div className="flex flex-col">
          {st.links.map((l) => (
            <div key={l.id} className="border-b border-border">
              <ConnectedAccountRow
                className="rounded-none border-0 bg-transparent px-0"
                icon={l.provider === "google" ? <GoogleMark /> : <CalendarDays className="size-5" />}
                name={l.label}
                detail={l.lastError ? <span className="text-destructive">{l.lastError}</span> : l.lastSyncAt ? `上次同步 ${ago(l.lastSyncAt)}` : "還沒同步"}
                onUnlink={async () => {
                  await api({ action: "delete", id: l.id });
                  toast.info("已中斷連結", "行事曆裡已經有的事件會留著。");
                  void load();
                }}
                unlinkLabel="中斷連結"
              />
              <div className="flex flex-wrap gap-5 pb-3 pl-12 text-sm">
                {(
                  [
                    ["syncExams", "考試"],
                    ["syncTasks", "排了日期的任務"],
                  ] as const
                ).map(([k, name]) => (
                  <label key={k} className="flex items-center gap-2">
                    <Switch
                      label={`同步${name}`}
                      checked={l[k]}
                      onCheckedChange={async (v) => {
                        await api({ action: "update", id: l.id, [k]: v });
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
          {!st.links.some((l) => l.provider === "google") && (
            <Button variant="secondary" onClick={connectGoogle} disabled={!st.google.configured || busy === "google"} title={st.google.configured ? undefined : "這個網站還沒設定 Google 登入"}>
              <GoogleMark />
              連結 Google 行事曆
            </Button>
          )}
          <Button variant="secondary" onClick={() => setCaldav("icloud")}>
            <CalendarDays className="size-4" />
            連結 iCloud 行事曆
          </Button>
          <Button variant="ghost" onClick={() => setCaldav("other")}>
            其他 CalDAV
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
          if (bad) toast.error("連上了，但第一次同步沒完成", bad.error);
          else toast.success("已連結行事曆", "考試和任務已經放上去了。");
          void load();
        }}
      />
    </>
  );
}

/** Account → calendars → pick one (or make "窩 Nook"). */
function CalDavDialog({ kind, onClose, onDone }: { kind: null | "icloud" | "other"; onClose: () => void; onDone: () => void }) {
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" closeLabel="關閉">
        {kind && <CalDavForm key={kind} kind={kind} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

function CalDavForm({ kind, onDone }: { kind: "icloud" | "other"; onDone: () => void }) {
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
      <DialogTitle>{kind === "icloud" ? "連結 iCloud 行事曆" : "連結 CalDAV 行事曆"}</DialogTitle>
      <DialogDescription>
        {kind === "icloud" ? (
          <>
            用 Apple ID 和一組「App 專用密碼」（不是你的 Apple ID 密碼）。到{" "}
            <a className="underline" href="https://account.apple.com/account/manage" target="_blank" rel="noreferrer">
              account.apple.com
            </a>{" "}
            → 登入與安全性 → App 專用密碼 產生一組。
          </>
        ) : (
          "Fastmail、Nextcloud、Radicale 等支援 CalDAV 的行事曆都可以。"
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
              <Label htmlFor="cd-url">伺服器網址</Label>
              <Input id="cd-url" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="https://…" inputMode="url" autoComplete="url" required />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cd-user">{kind === "icloud" ? "Apple ID" : "帳號"}</Label>
            <Input id="cd-user" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cd-pass">{kind === "icloud" ? "App 專用密碼" : "密碼"}</Label>
            <PasswordInput id="cd-pass" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <p className="text-xs text-muted-foreground">密碼加密後存在伺服器，只用來同步這個行事曆；中斷連結就會刪掉。</p>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "連線中…" : "下一步"}
          </Button>
        </form>
      ) : (
        <div className="mt-2 flex flex-col gap-3">
          <Label>同步到哪個行事曆</Label>
          <RadioGroup value={pick} onValueChange={setPick} className="flex max-h-60 flex-col gap-2 overflow-y-auto">
            <label className="flex items-center gap-2.5 text-sm">
              <RadioGroupItem value="new" id="cal-new" />
              新增一個「窩 Nook」行事曆（建議）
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
              上一步
            </Button>
            <Button variant="primary" onClick={connect} disabled={busy}>
              {busy ? "連結中…" : "連結"}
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
  if (!cals) return <p className="pb-3 pl-12 text-xs text-muted-foreground">讀取你的行事曆…</p>;

  const read = new Set(link.read ?? []);
  const save = async (calendarId: string, next: string[]) => {
    setSaving(true);
    try {
      await api({ action: "google-set", calendarId, read: next });
      if (calendarId !== link.calendarId) {
        await runCalendarSync(userId);
        toast.success("已換行事曆", "Nook 的考試和任務搬過去了，原本那邊的已經清掉。");
      }
    } catch (e) {
      toast.error("沒有存好", (e as Error).message);
    }
    setSaving(false);
    onChanged();
  };
  const nameOf = (c: GCal) => (c.primary ? `${c.name}（主要）` : c.name);
  const oldNook = cals.find((c) => c.name === "窩 Nook" && !c.primary && c.id !== link.calendarId);

  return (
    <div className="space-y-3 pb-4 pl-12 text-sm">
      {!link.own && <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">現在寫在 Nook 之前幫你建的「窩 Nook」行事曆。選一個你自己的行事曆，Nook 會把它的項目搬過去。</p>}
      <div className="flex items-center gap-3">
        <span className="w-24 shrink-0 text-muted-foreground">寫入到</span>
        <Select value={link.calendarId} onValueChange={(v) => void save(v, [...read])} disabled={saving}>
          <SelectTrigger className="h-8 min-w-0 flex-1" aria-label="Nook 寫入的行事曆">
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
      <p className="-mt-1 pl-[6.75rem] text-xs text-muted-foreground">只會新增、修改、刪除 Nook 自己的考試和任務，你原本的活動不會動。</p>
      <div className="flex items-start gap-3">
        <span className="w-24 shrink-0 pt-0.5 text-muted-foreground">在 Nook 顯示</span>
        <ul className="min-w-0 flex-1 space-y-1.5">
          {/* the old Nook-made calendar only holds Nook's own entries: nothing to show from it */}
          {cals
            .filter((c) => c.name !== "窩 Nook")
            .map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <Checkbox
                  aria-label={`在 Nook 顯示「${c.name}」`}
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
          <span className="flex-1">Nook 之前建的「窩 Nook」行事曆已經用不到了。</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              try {
                await api({ action: "google-delete-nook-calendar", calendarId: oldNook.id });
                toast.success("已刪除「窩 Nook」行事曆");
                onChanged();
              } catch (e) {
                toast.error("沒有刪掉", (e as Error).message);
              }
            }}
          >
            刪除它
          </Button>
        </div>
      )}
    </div>
  );
}
