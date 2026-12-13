"use client";

import { useEffect, useMemo, useState } from "react";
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
} from "@yuhuanowo/yunui";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { Ban, LogOut, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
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

const initials = (n: string) => n.trim().slice(0, 1).toUpperCase() || "?";

export function UsersSection() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("created");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [open, setOpen] = useState<string | null>(null);
  // search as you type, after a short pause
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q), 250);
    return () => window.clearTimeout(t);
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
    <Section title="使用者" description="找人、看他們用了什麼，停用或刪除帳號。" onReload={reload} loading={loading} error={error} ready={!!data}>
      <SearchInput value={q} onChange={setQ} placeholder="找名字或 Email" aria-label="找使用者" className="max-w-md" />
      <div className="card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {head("name", "使用者")}
              {head("created", "註冊", undefined, true)}
              {head("active", "最近上線")}
              <TableHead className="max-xl:hidden">登入方式</TableHead>
              {head("rows", "同步資料", "right", true)}
              {head("storage", "資料夾", "right", true)}
              {head("ai", "夥伴 30 天", "right", true)}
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
                        {u.role === "admin" && <Badge variant="secondary">管理員</Badge>}
                        {u.banned && <Badge variant="destructive">已停用</Badge>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground max-md:hidden">{fmtDate(u.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{ago(u.lastActive)}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground max-xl:hidden">{u.providers.map((p) => PROVIDER_NAMES[p] ?? p).join("、") || "—"}</TableCell>
                <TableCell align="right" className="tabular-nums max-md:hidden">
                  {u.syncedRows}
                </TableCell>
                <TableCell align="right" className="tabular-nums max-md:hidden">
                  {fmtBytes(u.storage)}
                </TableCell>
                <TableCell align="right" className="whitespace-nowrap tabular-nums max-md:hidden">
                  {u.aiTurns} 次<span className="block text-xs text-muted-foreground">{fmtUsd(u.aiUsd)}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data && data.users.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">沒有符合的人</p>}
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

const device = (ua: string | null) => {
  if (!ua) return "不明裝置";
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
              : "裝置";
  const b = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "瀏覽器";
  return `${os} 上的 ${b}`;
};

function UserDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { data: d, reload } = useAdmin<Detail>(id ? `/api/admin/users/${id}` : null);
  const [ban, setBan] = useState(false);
  const [del, setDel] = useState(false);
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
  return (
    <Sheet open={!!id} onClose={onClose} title={u?.name ?? "使用者"} closeLabel="關閉" className="w-[min(480px,calc(100vw-1.5rem))] max-w-none">
      {!u || u.id !== id ? (
        <p className="p-4 text-sm text-muted-foreground">讀取中…</p>
      ) : (
        <div className="flex flex-col gap-5 p-1" data-user-detail={u.email}>
          <div className="flex items-center gap-3">
            <Avatar className="size-12">
              {u.image && <AvatarImage src={u.image} alt="" />}
              <AvatarFallback>{initials(u.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate font-semibold">
                {u.name}
                {u.role === "admin" && <Badge variant="secondary">管理員</Badge>}
                {u.banned && <Badge variant="destructive">已停用</Badge>}
              </p>
              <p className="truncate text-sm text-muted-foreground">{u.email}</p>
            </div>
          </div>
          {u.banned && (
            <p className="rounded-xl bg-error-soft px-3 py-2 text-sm">
              停用中{u.banReason ? `：${u.banReason}` : ""}
              {u.banExpires ? `（到 ${fmtDate(u.banExpires)}）` : "（沒有期限）"}
            </p>
          )}
          <Panel title="資料">
            <div className="px-4 py-2">
              <KV k="註冊" v={fmtDate(u.createdAt)} />
              <KV k="登入方式" v={d.accounts.map((a) => PROVIDER_NAMES[a.provider] ?? a.provider).join("、") || "—"} />
              <KV k="任務／考試" v={`${d.counts.tasks} ／ ${d.counts.exams}`} />
              <KV k="專注" v={`${d.counts.sessions} 段 · ${d.counts.focusMin} 分鐘`} />
              <KV k="好友／群組" v={`${d.counts.friends} ／ ${d.groups.map((g) => g.name).join("、") || "—"}`} />
              <KV k="資料夾" v={`${d.files.count} 個檔案 · ${fmtBytes(d.files.bytes)}`} />
              <KV k="夥伴（14 天）" v={`${totals.turns} 次 · ${fmtUsd(totals.usd)} · ${d.counts.threads} 段對話`} />
            </div>
          </Panel>
          <SettingsGroup title={`登入中的裝置（${d.sessions.length}）`}>
            {d.sessions.length === 0 && <p className="py-3 text-sm text-muted-foreground">沒有登入中的裝置</p>}
            {d.sessions.map((s) => (
              <SettingRow
                key={s.id}
                title={device(s.ua)}
                description={`${ipLabel(s.ip)} · 最近 ${ago(s.updatedAt)}${s.impersonatedBy ? " · 管理員代登" : ""}`}
                control={
                  <Button size="sm" variant="ghost" onClick={() => void run({ action: "revokeSession", sessionId: s.id }, "已登出這個裝置")}>
                    登出
                  </Button>
                }
              />
            ))}
          </SettingsGroup>
          <SettingsGroup title="管理">
            <SettingRow
              title="角色"
              description="管理員能進這個後台。NOOK_ADMIN_EMAILS 裡的人一律是管理員。"
              control={
                <SegmentedSelect
                  options={[
                    { value: "user", label: "一般" },
                    { value: "admin", label: "管理員" },
                  ]}
                  value={u.role === "admin" ? "admin" : "user"}
                  onChange={(v) => void run({ action: "setRole", role: v }, "已更新角色")}
                />
              }
            />
            <SettingRow
              title="夥伴今天的額度"
              description="把今天的次數與花費歸零。"
              control={
                <Button size="sm" variant="secondary" onClick={() => void run({ action: "resetQuota" }, "已重設今天的額度")}>
                  <RotateCcw className="size-3.5" />
                  重設
                </Button>
              }
            />
            <SettingRow
              title="登出所有裝置"
              control={
                <Button size="sm" variant="secondary" onClick={() => void run({ action: "revokeAll" }, "已登出所有裝置")}>
                  <LogOut className="size-3.5" />
                  全部登出
                </Button>
              }
            />
            <SettingRow
              title={u.banned ? "恢復這個帳號" : "停用這個帳號"}
              description={u.banned ? "恢復後就能再登入。" : "會立刻登出所有裝置，之後也不能再登入。"}
              control={
                u.banned ? (
                  <Button size="sm" variant="secondary" onClick={() => void run({ action: "unban" }, "已恢復")}>
                    <ShieldCheck className="size-3.5" />
                    恢復
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setBan(true)}>
                    <Ban className="size-3.5" />
                    停用
                  </Button>
                )
              }
            />
            <SettingRow
              title="刪除帳號"
              description="帳號和同步的資料、資料夾、對話都會刪掉，不能復原。"
              control={
                <Button size="sm" variant="destructive" onClick={() => setDel(true)}>
                  <Trash2 className="size-3.5" />
                  刪除
                </Button>
              }
            />
          </SettingsGroup>
          <BanDialog open={ban} onClose={() => setBan(false)} onBan={async (reason, days) => (await run({ action: "ban", reason, days }, "已停用")) && setBan(false)} />
          <DeleteDialog
            open={del}
            email={u.email}
            onClose={() => setDel(false)}
            onDelete={async (confirm) => {
              if (await run({ action: "delete", confirm }, "已刪除帳號")) {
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
  const [reason, setReason] = useState("");
  const [days, setDays] = useState("0");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel="取消">
        <DialogHeader>
          <DialogTitle>停用這個帳號</DialogTitle>
          <DialogDescription>會立刻登出所有裝置，期限內不能再登入。</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ban-reason">原因（會顯示給他）</Label>
            <Input id="ban-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="例如：洗版" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>期限</Label>
            <SegmentedSelect
              options={[
                { value: "1", label: "1 天" },
                { value: "7", label: "7 天" },
                { value: "30", label: "30 天" },
                { value: "0", label: "沒有期限" },
              ]}
              value={days}
              onChange={setDays}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="destructive" onClick={() => onBan(reason.trim(), days === "0" ? undefined : Number(days))}>
            停用
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ open, email, onClose, onDelete }: { open: boolean; email: string; onClose: () => void; onDelete: (confirm: string) => void }) {
  const [text, setText] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel="取消">
        <DialogHeader>
          <DialogTitle>刪除這個帳號？</DialogTitle>
          <DialogDescription>帳號與它所有的資料都會刪掉，不能復原。輸入這個帳號的 Email 確認。</DialogDescription>
        </DialogHeader>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={email} aria-label="輸入 Email 確認" />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="destructive" disabled={text.trim().toLowerCase() !== email.toLowerCase()} onClick={() => onDelete(text)}>
            刪除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Loopback / unspecified addresses mean the request came from this machine (or a proxy that hid the address). */
function ipLabel(ip: string | null) {
  if (!ip) return "IP 不明";
  const v = ip.replace(/^(::ffff:|0{0,4}(:0{1,4}){4}:ffff:)/i, "");
  const zeros = /^[0:]+$/.test(v);
  const loop6 = /^[0:]+:0*1$/.test(v);
  return zeros || loop6 || v === "0.0.0.0" || v.startsWith("127.") ? "本機" : v;
}
