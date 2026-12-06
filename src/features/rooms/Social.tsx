"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { Check, Copy, LogOut, RefreshCw, Trophy, UserMinus, UserPlus, Users, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage, Badge, Button, EmptyState, IconButton, Input, Label, NumberInput, Progress, toast } from "@yuhuanowo/yunui";
import { useSessionUser } from "@/lib/auth/session-client";
import { useRoomUi } from "@/features/room/store";
import type { PublicUser, SocialState } from "@/lib/social/types";

/* ---------------------------------- data ---------------------------------- */

type Action = Record<string, unknown> & { action: string };

const tz = () => -new Date().getTimezoneOffset();

export const useSocial = create<{
  data: SocialState | null;
  loading: boolean;
  load: () => Promise<void>;
  act: (a: Action) => Promise<boolean>;
}>()((set) => ({
  data: null,
  loading: false,
  load: async () => {
    set({ loading: true });
    try {
      const r = await fetch(`/api/social?tz=${tz()}`);
      if (r.ok) set({ data: (await r.json()) as SocialState });
    } finally {
      set({ loading: false });
    }
  },
  act: async (a) => {
    const r = await fetch(`/api/social?tz=${tz()}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
    const j = (await r.json().catch(() => ({}))) as SocialState & { message?: string };
    if (!r.ok) {
      toast.error(j.message ?? "沒有成功，請再試一次。");
      return false;
    }
    set({ data: j });
    return true;
  },
}));

const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60 ? `${m % 60} 分` : ""}`.trim() : `${m} 分`);

function Person({ u, size = "size-8" }: { u: PublicUser; size?: string }) {
  return (
    <Avatar className={size}>
      {u.image && <AvatarImage src={u.image} alt="" />}
      <AvatarFallback className="bg-foreground/10 text-xs font-medium">{u.name.slice(0, 1)}</AvatarFallback>
    </Avatar>
  );
}

function copy(text: string, what: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success(`已複製${what}`));
}

/** Gate: social needs an account; loads the state once signed in. */
function useSignedInSocial() {
  const user = useSessionUser((s) => s.user);
  const { data, load } = useSocial();
  useEffect(() => {
    if (user) void load();
  }, [user, load]);
  return { user, data };
}

function SignInFirst({ what }: { what: string }) {
  return (
    <EmptyState
      icon={<Users className="size-5" />}
      title={`登入後就能${what}`}
      description="好友和群組需要帳號，才能在不同裝置看到彼此這週讀了多久。"
      action={
        <Button variant="secondary" size="sm" onClick={() => useRoomUi.getState().setSettings(true, "account")}>
          去登入
        </Button>
      }
    />
  );
}

/* --------------------------------- friends -------------------------------- */

export function FriendsPane() {
  const { user, data } = useSignedInSocial();
  const act = useSocial((s) => s.act);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  if (!user) return <SignInFirst what="加好友" />;
  if (!data) return <p className="py-6 text-center text-sm text-muted-foreground">載入中…</p>;
  const friends = data.friends.filter((f) => f.status === "friend");
  const incoming = data.friends.filter((f) => f.status === "incoming");
  const outgoing = data.friends.filter((f) => f.status === "outgoing");
  const board = [...friends.map((f) => ({ ...f, me: false })), { ...data.me, todayMinutes: 0, me: true }].sort((a, b) => b.weekMinutes - a.weekMinutes);
  const top = Math.max(60, ...board.map((b) => b.weekMinutes));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2">
        <div>
          <p className="text-xs text-muted-foreground">你的好友碼</p>
          <p className="font-mono text-base tracking-[0.2em]">{data.me.friendCode}</p>
        </div>
        <IconButton label="複製好友碼" icon={<Copy />} onClick={() => copy(data.me.friendCode, "好友碼")} />
      </div>

      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const ok = await act({ action: "add-friend", code });
          setBusy(false);
          if (ok) {
            setCode("");
            toast.success("已送出邀請");
          }
        }}
      >
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="朋友的好友碼" aria-label="朋友的好友碼" />
        <Button type="submit" variant="secondary" loading={busy} disabled={code.trim().length < 4}>
          <UserPlus className="size-4" />
          加好友
        </Button>
      </form>

      {incoming.length > 0 && (
        <section>
          <Label className="mb-2 block">想加你好友</Label>
          <ul className="space-y-1.5">
            {incoming.map((f) => (
              <li key={f.id} className="flex items-center gap-2.5">
                <Person u={f} />
                <span className="flex-1 truncate text-sm">{f.name}</span>
                <IconButton label="接受" icon={<Check />} onClick={() => void act({ action: "accept-friend", userId: f.id })} />
                <IconButton label="拒絕" icon={<X />} onClick={() => void act({ action: "remove-friend", userId: f.id })} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {friends.length === 0 ? (
        <p className="text-sm text-muted-foreground">還沒有好友。把好友碼傳給同學，加了之後就能看到彼此這週讀了多久。</p>
      ) : (
        <section>
          <Label className="mb-2 flex items-center gap-1.5">
            <Trophy className="size-3.5" />
            這週專注
          </Label>
          <ol className="space-y-2">
            {board.map((f, i) => (
              <li key={f.id} className="group flex items-center gap-2.5">
                <span className="w-4 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                <Person u={f} size="size-7" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate">
                      {f.name}
                      {f.me && <span className="ml-1 text-xs text-muted-foreground">（你）</span>}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{fmt(f.weekMinutes)}</span>
                  </div>
                  <Progress value={(f.weekMinutes / top) * 100} className="mt-1.5 h-1 bg-foreground/10" />
                </div>
                {f.me ? (
                  <span className="size-9 shrink-0" aria-hidden />
                ) : (
                  <IconButton
                    label={`刪除好友 ${f.name}`}
                    icon={<UserMinus />}
                    className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => void act({ action: "remove-friend", userId: f.id })}
                  />
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {outgoing.length > 0 && (
        <p className="text-xs text-muted-foreground">
          等待回覆：{outgoing.map((f) => f.name).join("、")}
        </p>
      )}
    </div>
  );
}

/* --------------------------------- groups --------------------------------- */

export function GroupsPane() {
  const { user, data } = useSignedInSocial();
  const act = useSocial((s) => s.act);
  const [mode, setMode] = useState<"none" | "create" | "join">("none");
  const [name, setName] = useState("");
  const [goal, setGoal] = useState(10);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  if (!user) return <SignInFirst what="加入讀書群組" />;
  if (!data) return <p className="py-6 text-center text-sm text-muted-foreground">載入中…</p>;

  const run = async (a: Action, done: string) => {
    setBusy(true);
    const ok = await act(a);
    setBusy(false);
    if (ok) {
      toast.success(done);
      setMode("none");
      setName("");
      setCode("");
    }
  };

  return (
    <div className="space-y-4">
      {data.groups.map((g) => {
        const goalMin = g.weeklyGoalMinutes;
        const reached = g.members.filter((m) => goalMin > 0 && m.weekMinutes >= goalMin).length;
        return (
          <section key={g.id} className="rounded-2xl border border-border p-3">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold">{g.name}</h3>
                <p className="text-xs text-muted-foreground">
                  {g.members.length} 人{goalMin > 0 && ` · 每人每週 ${fmt(goalMin)} · ${reached} 人達標`}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                <Button size="sm" variant="ghost" onClick={() => copy(g.inviteCode, "邀請碼")} title="複製邀請碼">
                  <span className="font-mono tracking-widest">{g.inviteCode}</span>
                  <Copy className="size-3.5" />
                </Button>
                {g.role === "owner" && (
                  <IconButton label="換一組邀請碼" icon={<RefreshCw />} onClick={() => void act({ action: "update-group", groupId: g.id, newInvite: true })} />
                )}
                <IconButton label="離開群組" icon={<LogOut />} onClick={() => void act({ action: "leave-group", groupId: g.id })} />
              </div>
            </div>
            <ol className="space-y-2">
              {g.members.map((m, i) => (
                <li key={m.id} className="flex items-center gap-2.5">
                  <span className="w-4 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                  <Person u={m} size="size-7" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate">
                        {m.name}
                        {m.id === data.me.id && <span className="ml-1 text-xs text-muted-foreground">（你）</span>}
                        {m.role === "owner" && (
                          <Badge variant="secondary" className="ml-1.5 h-4 px-1.5 text-[10px]">
                            建立者
                          </Badge>
                        )}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {fmt(m.weekMinutes)}
                        {goalMin > 0 && ` / ${fmt(goalMin)}`}
                      </span>
                    </div>
                    <Progress value={Math.min(100, (m.weekMinutes / Math.max(goalMin || Math.max(60, ...g.members.map((x) => x.weekMinutes)), 1)) * 100)} className="mt-1.5 h-1 bg-foreground/10" />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        );
      })}

      {data.groups.length === 0 && mode === "none" && (
        <p className="text-sm text-muted-foreground">和同學開一個群組，設定每週目標，看大家這週讀了多久。</p>
      )}

      {mode === "none" && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setMode("create")}>
            建立群組
          </Button>
          <Button variant="secondary" onClick={() => setMode("join")}>
            用邀請碼加入
          </Button>
        </div>
      )}
      {mode === "create" && (
        <form
          className="space-y-2.5 rounded-2xl border border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ action: "create-group", name, weeklyGoalMinutes: Math.round(goal * 60) }, "已建立群組");
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="群組名稱，例如：期末衝刺" aria-label="群組名稱" maxLength={40} required autoFocus />
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">每人每週目標（小時）</span>
            <NumberInput value={goal} onChange={(v) => setGoal(Math.max(0, Math.min(100, Number(v) || 0)))} min={0} max={100} step={1} aria-label="每週目標小時" className="w-28" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMode("none")}>
              取消
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              建立
            </Button>
          </div>
        </form>
      )}
      {mode === "join" && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ action: "join-group", code }, "已加入群組");
          }}
        >
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="6 位邀請碼" aria-label="群組邀請碼" autoFocus />
          <Button type="submit" variant="primary" loading={busy} disabled={code.trim().length < 4}>
            加入
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMode("none")}>
            取消
          </Button>
        </form>
      )}
    </div>
  );
}
