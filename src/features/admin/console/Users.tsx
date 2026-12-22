"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  SearchInput,
  SegmentedSelect,
  Sheet,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from "@yuhuanowo/yunui";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { Ban, Copy, KeyRound, LogOut, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { act, ago, fmtBytes, fmtDate, fmtUsd, PROVIDER_NAMES, useAdmin } from "./api";
import { KV, Panel, Section } from "./parts";

interface UserRow {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string | null;
  banned: boolean;
  createdAt: string;
  lastActive: string | null;
  providers: string[];
  syncedRows: number;
  storage: number;
  aiTurns: number;
  aiUsd: number;
}
type Sort = "created" | "active" | "name" | "email" | "storage" | "ai" | "rows";
type T = ReturnType<typeof useTranslations<"admin">>;

const initials = (n: string) => n.trim().slice(0, 1).toUpperCase() || "?";

export function UsersSection() {
  const t = useTranslations("admin");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("created");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [open, setOpen] = useState<string | null>(null);
  // search as you type, after a short pause
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(q), 250);
    return () => window.clearTimeout(timer);
  }, [q]);
  const url = `/api/admin/users?q=${encodeURIComponent(query)}&sort=${sort}&dir=${dir}`;
  const { data, error, loading, reload } = useAdmin<{ users: UserRow[] }>(url);
  const head = (key: Sort, label: string, align?: "right", wide = false) => (
    <TableHead
      align={align}
      className={wide ? "max-md:hidden" : undefined}
      sortDirection={sort === key ? dir : false}
      onSort={() => {
        if (sort === key) setDir(dir === "asc" ? "desc" : "asc");
        else {
          setSort(key);
          setDir(key === "name" || key === "email" ? "asc" : "desc");
        }
      }}
    >
      {label}
    </TableHead>
  );
  return (
    <Section title={t("nav.users")} description={t("users.description")} onReload={reload} loading={loading} error={error} ready={!!data}>
      <SearchInput value={q} onChange={setQ} placeholder={t("users.search.placeholder")} aria-label={t("users.search.label")} className="max-w-md" />
      <div className={`card overflow-x-auto max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)]`}>
        <Table>
          <TableHeader>
            <TableRow>
              {head("name", t("users.cols.user"))}
              {head("created", t("users.cols.created"), undefined, true)}
              {head("active", t("users.cols.active"))}
              <TableHead className="max-xl:hidden">{t("users.cols.providers")}</TableHead>
              {head("rows", t("users.cols.rows"), "right", true)}
              {head("storage", t("users.cols.storage"), "right", true)}
              {head("ai", t("users.cols.ai"), "right", true)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.users ?? []).map((u) => (
              <TableRow key={u.id} className="cursor-pointer" onClick={() => setOpen(u.id)} data-user={u.email}>
                <TableCell className="max-w-72">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="size-8">
                      {u.image && <AvatarImage src={u.image} alt="" />}
                      <AvatarFallback>{initials(u.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-medium">
                        {u.name}
                        {u.role === "admin" && <Badge variant="secondary">{t("users.badge.admin")}</Badge>}
                        {u.banned && <Badge variant="destructive">{t("users.badge.suspended")}</Badge>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground max-md:hidden">{fmtDate(u.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{ago(u.lastActive)}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground max-xl:hidden">{u.providers.map((p) => PROVIDER_NAMES[p] ?? p).join(t("common.listSep")) || "—"}</TableCell>
                <TableCell align="right" className="tabular-nums max-md:hidden">
                  {u.syncedRows}
                </TableCell>
                <TableCell align="right" className="tabular-nums max-md:hidden">
                  {fmtBytes(u.storage)}
                </TableCell>
                <TableCell align="right" className="whitespace-nowrap tabular-nums max-md:hidden">
                  {t("users.uses", { count: u.aiTurns })}
                  <span className="block text-xs text-muted-foreground">{fmtUsd(u.aiUsd)}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data && data.users.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("users.empty")}</p>}
      </div>
      <UserDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />
    </Section>
  );
}

interface Detail {
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
    role: string | null;
    banned: boolean;
    banReason: string | null;
    banExpires: string | null;
    createdAt: string;
    emailVerified: boolean;
  };
  sessions: { id: string; createdAt: string; updatedAt: string; expiresAt: string; ip: string | null; ua: string | null; impersonatedBy: string | null }[];
  accounts: { provider: string; createdAt: string }[];
  groups: { id: string; name: string; role: string }[];
  usage: { day: string; turns: number; nudges: number; usd: number }[];
  files: { count: number; bytes: number };
  counts: { tasks: number; exams: number; sessions: number; focusMin: number; friends: number; threads: number };
}

const device = (ua: string | null, t: T) => {
  if (!ua) return t("users.drawer.deviceUnknown");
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
              : t("users.drawer.osFallback");
  const b = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : t("users.drawer.browserFallback");
  return t("users.drawer.device", { os, browser: b });
};

function UserDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const t = useTranslations("admin");
  const { data: d, reload } = useAdmin<Detail>(id ? `/api/admin/users/${id}` : null);
  const [ban, setBan] = useState(false);
  const [del, setDel] = useState(false);
  // the reset link is shown once: it lives only in this state, until the dialog is closed
  const [link, setLink] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const run = async (body: unknown, ok: string) => {
    if (!id) return false;
    const done = await act(`/api/admin/users/${id}`, body, ok);
    if (done) {
      await reload();
      onChanged();
    }
    return done;
  };
  const totals = useMemo(() => (d?.usage ?? []).reduce((a, r) => ({ turns: a.turns + r.turns, usd: a.usd + r.usd }), { turns: 0, usd: 0 }), [d]);
  const u = d?.user;
  const suspended = (reason: string | null, expires: string | null) =>
    reason
      ? expires
        ? t("users.drawer.suspendedReasonDate", { reason, date: fmtDate(expires) })
        : t("users.drawer.suspendedReasonForever", { reason })
      : expires
        ? t("users.drawer.suspendedDate", { date: fmtDate(expires) })
        : t("users.drawer.suspendedForever");
  return (
    <Sheet open={!!id} onClose={onClose} title={t("users.drawer.title")} closeLabel={t("common.close")} className="sm:w-[min(480px,calc(100vw-1.5rem))] sm:max-w-none">
      {!u || u.id !== id ? (
        <p className="p-4 text-sm text-muted-foreground">{t("users.drawer.loading")}</p>
      ) : (
        <div className="flex flex-col gap-5 p-1 pb-6" data-user-detail={u.email}>
          <div className="flex items-center gap-3">
            <Avatar className="size-12">
              {u.image && <AvatarImage src={u.image} alt="" />}
              <AvatarFallback>{initials(u.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate font-semibold">
                {u.name}
                {u.role === "admin" && <Badge variant="secondary">{t("users.badge.admin")}</Badge>}
                {u.banned && <Badge variant="destructive">{t("users.badge.suspended")}</Badge>}
              </p>
              <p className="truncate text-sm text-muted-foreground">{u.email}</p>
            </div>
          </div>
          {u.banned && <p className="rounded-xl bg-error-soft px-3 py-2 text-sm">{suspended(u.banReason, u.banExpires)}</p>}
          <Panel title={t("users.drawer.info")}>
            <div className="px-4 py-2">
              <KV k={t("users.drawer.signedUp")} v={fmtDate(u.createdAt)} />
              <KV k={t("users.drawer.signIn")} v={d.accounts.map((a) => PROVIDER_NAMES[a.provider] ?? a.provider).join(t("common.listSep")) || "—"} />
              <KV k={t("users.drawer.tasksExams")} v={`${d.counts.tasks} ／ ${d.counts.exams}`} />
              <KV k={t("users.drawer.focus")} v={t("users.drawer.focusValue", { sessions: d.counts.sessions, min: d.counts.focusMin })} />
              <KV k={t("users.drawer.friendsGroups")} v={`${d.counts.friends} ／ ${d.groups.map((g) => g.name).join(t("common.listSep")) || "—"}`} />
              <KV k={t("users.drawer.folder")} v={t("users.drawer.folderValue", { count: d.files.count, size: fmtBytes(d.files.bytes) })} />
              <KV k={t("users.drawer.companion14")} v={t("users.drawer.companion14Value", { turns: totals.turns, usd: fmtUsd(totals.usd), threads: d.counts.threads })} />
            </div>
          </Panel>
          <SettingsGroup title={t("users.drawer.sessions", { n: d.sessions.length })}>
            {d.sessions.length === 0 && <p className="py-3 text-sm text-muted-foreground">{t("users.drawer.sessionsEmpty")}</p>}
            {d.sessions.map((s) => (
              <SettingRow
                stack={false}
                key={s.id}
                title={device(s.ua, t)}
                description={
                  s.impersonatedBy
                    ? t("users.drawer.sessionDescAdmin", { ip: ipLabel(s.ip, t), ago: ago(s.updatedAt) })
                    : t("users.drawer.sessionDesc", { ip: ipLabel(s.ip, t), ago: ago(s.updatedAt) })
                }
                control={
                  <Button size="sm" variant="ghost" onClick={() => void run({ action: "revokeSession", sessionId: s.id }, t("users.drawer.sessionSignedOut"))}>
                    {t("users.drawer.signOut")}
                  </Button>
                }
              />
            ))}
          </SettingsGroup>
          <SettingsGroup title={t("users.drawer.manage")}>
            <SettingRow
              stack={false}
              title={t("users.drawer.role.title")}
              description={t("users.drawer.role.desc")}
              control={
                <SegmentedSelect
                  options={[
                    { value: "user", label: t("users.drawer.role.user") },
                    { value: "admin", label: t("users.drawer.role.admin") },
                  ]}
                  value={u.role === "admin" ? "admin" : "user"}
                  onChange={(v) => void run({ action: "setRole", role: v }, t("users.drawer.role.saved"))}
                />
              }
            />
            <SettingRow
              stack={false}
              title={t("users.drawer.quota.title")}
              description={t("users.drawer.quota.desc")}
              control={
                <Button size="sm" variant="secondary" onClick={() => void run({ action: "resetQuota" }, t("users.drawer.quota.saved"))}>
                  <RotateCcw className="size-3.5" />
                  {t("users.drawer.quota.button")}
                </Button>
              }
            />
            <SettingRow
              stack={false}
              title={t("users.drawer.reset.title")}
              description={t("users.drawer.reset.desc")}
              control={
                <Button
                  size="sm"
                  variant="secondary"
                  loading={making}
                  onClick={async () => {
                    setMaking(true);
                    const r = await fetch(`/api/admin/users/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "resetLink" }) }).catch(
                      () => null,
                    );
                    const j = (await r?.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
                    setMaking(false);
                    if (!r?.ok || !j?.url) return toast.error(t("common.didntWork"), j?.error ?? t("common.statusCode", { status: r?.status ?? 0 }));
                    setLink(j.url);
                    onChanged();
                  }}
                >
                  <KeyRound className="size-3.5" />
                  {t("users.drawer.reset.button")}
                </Button>
              }
            />
            <SettingRow
              stack={false}
              title={t("users.drawer.signOutAll.title")}
              control={
                <Button size="sm" variant="secondary" onClick={() => void run({ action: "revokeAll" }, t("users.drawer.signOutAll.saved"))}>
                  <LogOut className="size-3.5" />
                  {t("users.drawer.signOutAll.button")}
                </Button>
              }
            />
            <SettingRow
              stack={false}
              title={u.banned ? t("users.drawer.ban.titleRestore") : t("users.drawer.ban.titleSuspend")}
              description={u.banned ? t("users.drawer.ban.descRestore") : t("users.drawer.ban.descSuspend")}
              control={
                u.banned ? (
                  <Button size="sm" variant="secondary" onClick={() => void run({ action: "unban" }, t("users.drawer.ban.restored"))}>
                    <ShieldCheck className="size-3.5" />
                    {t("users.drawer.ban.restore")}
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setBan(true)}>
                    <Ban className="size-3.5" />
                    {t("users.drawer.ban.suspend")}
                  </Button>
                )
              }
            />
            <SettingRow
              stack={false}
              title={t("users.drawer.delete.title")}
              description={t("users.drawer.delete.desc")}
              control={
                <Button size="sm" variant="destructive" onClick={() => setDel(true)}>
                  <Trash2 className="size-3.5" />
                  {t("users.drawer.delete.button")}
                </Button>
              }
            />
          </SettingsGroup>
          <Dialog open={link !== null} onOpenChange={(o) => !o && setLink(null)}>
            <DialogContent closeLabel={t("common.close")}>
              <DialogHeader>
                <DialogTitle>{t("users.drawer.reset.dialogTitle", { email: u.email })}</DialogTitle>
                <DialogDescription>{t("users.drawer.reset.dialogDesc")}</DialogDescription>
              </DialogHeader>
              <Input readOnly value={link ?? ""} aria-label={t("users.drawer.reset.linkLabel")} onFocus={(e) => e.currentTarget.select()} data-reset-link />
              <DialogFooter>
                <Button
                  variant="primary"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(link ?? "").catch(() => {});
                    toast.success(t("users.drawer.reset.copied"));
                  }}
                >
                  <Copy className="size-4" />
                  {t("users.drawer.reset.copy")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <BanDialog open={ban} onClose={() => setBan(false)} onBan={async (reason, days) => (await run({ action: "ban", reason, days }, t("users.drawer.ban.suspended"))) && setBan(false)} />
          <DeleteDialog
            open={del}
            email={u.email}
            onClose={() => setDel(false)}
            onDelete={async (confirm) => {
              if (await run({ action: "delete", confirm }, t("users.drawer.delete.saved"))) {
                setDel(false);
                onClose();
              }
            }}
          />
        </div>
      )}
    </Sheet>
  );
}

function BanDialog({ open, onClose, onBan }: { open: boolean; onClose: () => void; onBan: (reason: string, days?: number) => void }) {
  const t = useTranslations("admin");
  const [reason, setReason] = useState("");
  const [days, setDays] = useState("0");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("users.drawer.dialogBan.cancel")}>
        <DialogHeader>
          <DialogTitle>{t("users.drawer.dialogBan.title")}</DialogTitle>
          <DialogDescription>{t("users.drawer.dialogBan.desc")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ban-reason">{t("users.drawer.dialogBan.reason")}</Label>
            <Input id="ban-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={t("users.drawer.dialogBan.reasonPlaceholder")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("users.drawer.dialogBan.length")}</Label>
            <SegmentedSelect
              options={[
                { value: "1", label: t("users.drawer.dialogBan.days", { count: 1 }) },
                { value: "7", label: t("users.drawer.dialogBan.days", { count: 7 }) },
                { value: "30", label: t("users.drawer.dialogBan.days", { count: 30 }) },
                { value: "0", label: t("users.drawer.dialogBan.forever") },
              ]}
              value={days}
              onChange={setDays}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("users.drawer.dialogBan.cancel")}
          </Button>
          <Button variant="destructive" onClick={() => onBan(reason.trim(), days === "0" ? undefined : Number(days))}>
            {t("users.drawer.dialogBan.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ open, email, onClose, onDelete }: { open: boolean; email: string; onClose: () => void; onDelete: (confirm: string) => void }) {
  const t = useTranslations("admin");
  const [text, setText] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("users.drawer.dialogDelete.cancel")}>
        <DialogHeader>
          <DialogTitle>{t("users.drawer.dialogDelete.title")}</DialogTitle>
          <DialogDescription>{t("users.drawer.dialogDelete.desc")}</DialogDescription>
        </DialogHeader>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={email} aria-label={t("users.drawer.dialogDelete.confirmAria")} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("users.drawer.dialogDelete.cancel")}
          </Button>
          <Button variant="destructive" disabled={text.trim().toLowerCase() !== email.toLowerCase()} onClick={() => onDelete(text)}>
            {t("users.drawer.dialogDelete.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Loopback / unspecified addresses mean the request came from this machine (or a proxy that hid the address). */
function ipLabel(ip: string | null, t: T) {
  if (!ip) return t("users.drawer.ipUnknown");
  const v = ip.replace(/^(::ffff:|0{0,4}(:0{1,4}){4}:ffff:)/i, "");
  const zeros = /^[0:]+$/.test(v);
  const loop6 = /^[0:]+:0*1$/.test(v);
  return zeros || loop6 || v === "0.0.0.0" || v.startsWith("127.") ? t("users.drawer.ipLocal") : v;
}
