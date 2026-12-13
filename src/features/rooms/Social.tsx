"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";
import { Check, Copy, LogOut, RefreshCw, Trophy, UserMinus, UserPlus, Users, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage, Badge, Button, EmptyState, IconButton, Input, Label, NumberInput, Progress, toast } from "@yuhuanowo/yunui";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { useSessionUser } from "@/lib/auth/session-client";
import { useRoomUi } from "@/features/room/store";
import type { PublicUser } from "@/lib/social/types";
import { useSocial } from "./socialStore";
export { useSocial };

/* ---------------------------------- data ---------------------------------- */

type Action = Record<string, unknown> & { action: string };

const fmt = (m: number) =>
  m >= 60 ? (m % 60 ? tr("social")("fmt.hourMin", { h: Math.floor(m / 60), m: m % 60 }) : tr("social")("fmt.hour", { h: Math.floor(m / 60) })) : tr("social")("fmt.min", { n: m });

function Person({ u, size = "size-8" }: { u: PublicUser; size?: string }) {
  return (
    <Avatar className={size}>
      {u.image && <AvatarImage src={u.image} alt="" />}
      <AvatarFallback className="bg-foreground/10 text-xs font-medium">{u.name.slice(0, 1)}</AvatarFallback>
    </Avatar>
  );
}

function copy(text: string, what: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success(tr("social")("copied", { what })));
}

/** Gate: social needs an account; loads the state once signed in. */
function useSignedInSocial() {
  const user = useSessionUser((s) => s.user);
  // until we know whether you're signed in, show "loading", not "sign in first"
  const loaded = useSessionUser((s) => s.loaded);
  const { data, load } = useSocial();
  useEffect(() => {
    if (user) void load();
  }, [user, load]);
  return { user, data, loaded };
}

function SignInFirst({ what }: { what: string }) {
  const tt = useTranslations("social");
  return (
    <EmptyState
      icon={
        <IconTile size={36}>
          <Users />
        </IconTile>
      }
      title={tt("signInFirst", { what })}
      description={tt("signInDetail")}
      action={
        <Button variant="secondary" size="sm" onClick={() => useRoomUi.getState().setSettings(true, "account")}>
          {tt("signIn")}
        </Button>
      }
    />
  );
}

/* --------------------------------- friends -------------------------------- */

export function FriendsPane() {
  const tt = useTranslations("social");
  const { user, data, loaded } = useSignedInSocial();
  const act = useSocial((s) => s.act);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  if (!loaded) return <p className="py-6 text-center text-sm text-muted-foreground">{tt("loading")}</p>;
  if (!user) return <SignInFirst what={tt("addFriendVerb")} />;
  if (!data) return <p className="py-6 text-center text-sm text-muted-foreground">{tt("loading")}</p>;
  const friends = data.friends.filter((f) => f.status === "friend");
  const incoming = data.friends.filter((f) => f.status === "incoming");
  const outgoing = data.friends.filter((f) => f.status === "outgoing");
  const board = [...friends.map((f) => ({ ...f, me: false })), { ...data.me, todayMinutes: 0, me: true }].sort((a, b) => b.weekMinutes - a.weekMinutes);
  const top = Math.max(60, ...board.map((b) => b.weekMinutes));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2">
        <div>
          <p className="text-xs text-muted-foreground">{tt("yourCode")}</p>
          <p className="font-mono text-base tracking-[0.2em]">{data.me.friendCode}</p>
        </div>
        <IconButton label={tt("copyFriendCode")} icon={<Copy />} onClick={() => copy(data.me.friendCode, tt("friendCode"))} />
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
            toast.success(tt("invited"));
          }
        }}
      >
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={tt("friendCodeInput")} aria-label={tt("friendCodeInput")} />
        <Button type="submit" variant="secondary" loading={busy} disabled={code.trim().length < 4}>
          <UserPlus className="size-4" />
          {tt("addFriend")}
        </Button>
      </form>

      {incoming.length > 0 && (
        <section>
          <Label className="mb-2 block">{tt("wantsToAdd")}</Label>
          <ul className="space-y-1.5">
            {incoming.map((f) => (
              <li key={f.id} className="flex items-center gap-2.5">
                <Person u={f} />
                <span className="flex-1 truncate text-sm">{f.name}</span>
                <IconButton label={tt("accept")} icon={<Check />} onClick={() => void act({ action: "accept-friend", userId: f.id })} />
                <IconButton label={tt("decline")} icon={<X />} onClick={() => void act({ action: "remove-friend", userId: f.id })} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {friends.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tt("noFriends")}</p>
      ) : (
        <section>
          <Label className="mb-2 flex items-center gap-1.5">
            <Trophy className="size-3.5" />
            {tt("thisWeek")}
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
                      {f.me && <span className="ml-1 text-xs text-muted-foreground">{tt("youParen")}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{fmt(f.weekMinutes)}</span>
                  </div>
                  <Progress value={(f.weekMinutes / top) * 100} className="mt-1.5 h-1 bg-foreground/10" />
                </div>
                {f.me ? (
                  <span className="size-9 shrink-0" aria-hidden />
                ) : (
                  <IconButton
                    label={tt("deleteFriend", { name: f.name })}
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

      {outgoing.length > 0 && <p className="text-xs text-muted-foreground">{tt("pending", { names: outgoing.map((f) => f.name).join(tt("joiner")) })}</p>}
    </div>
  );
}

/* --------------------------------- groups --------------------------------- */

export function GroupsPane() {
  const tt = useTranslations("social");
  const { user, data, loaded } = useSignedInSocial();
  const act = useSocial((s) => s.act);
  const [mode, setMode] = useState<"none" | "create" | "join">("none");
  const [name, setName] = useState("");
  const [goal, setGoal] = useState(10);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  if (!loaded) return <p className="py-6 text-center text-sm text-muted-foreground">{tt("loading")}</p>;
  if (!user) return <SignInFirst what={tt("joinGroupVerb")} />;
  if (!data) return <p className="py-6 text-center text-sm text-muted-foreground">{tt("loading")}</p>;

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
                  {tt("members", { n: g.members.length })}
                  {goalMin > 0 && tt("goalLine", { goal: fmt(goalMin), n: reached })}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                <Button size="sm" variant="ghost" onClick={() => copy(g.inviteCode, tt("inviteCode"))} title={tt("copyInvite")}>
                  <span className="font-mono tracking-widest">{g.inviteCode}</span>
                  <Copy className="size-3.5" />
                </Button>
                {g.role === "owner" && <IconButton label={tt("newInvite")} icon={<RefreshCw />} onClick={() => void act({ action: "update-group", groupId: g.id, newInvite: true })} />}
                <IconButton label={tt("leaveGroup")} icon={<LogOut />} onClick={() => void act({ action: "leave-group", groupId: g.id })} />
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
                        {m.id === data.me.id && <span className="ml-1 text-xs text-muted-foreground">{tt("youParen")}</span>}
                        {m.role === "owner" && (
                          <Badge variant="secondary" className="ml-1.5 h-4 px-1.5 text-[10px]">
                            {tt("owner")}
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

      {data.groups.length === 0 && mode === "none" && <p className="text-sm text-muted-foreground">{tt("noGroups")}</p>}

      {mode === "none" && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setMode("create")}>
            {tt("createGroup")}
          </Button>
          <Button variant="secondary" onClick={() => setMode("join")}>
            {tt("joinByCode")}
          </Button>
        </div>
      )}
      {mode === "create" && (
        <form
          className="space-y-2.5 rounded-2xl border border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ action: "create-group", name, weeklyGoalMinutes: Math.round(goal * 60) }, tt("groupCreated"));
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={tt("groupName")} aria-label={tt("groupNameLabel")} maxLength={40} required autoFocus />
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{tt("weeklyGoal")}</span>
            <NumberInput value={goal} onChange={(v) => setGoal(Math.max(0, Math.min(100, Number(v) || 0)))} min={0} max={100} step={1} aria-label={tt("weeklyGoalLabel")} className="w-28" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMode("none")}>
              {tt("cancel")}
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              {tt("create")}
            </Button>
          </div>
        </form>
      )}
      {mode === "join" && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ action: "join-group", code }, tt("groupJoined"));
          }}
        >
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={tt("codePlaceholder")} aria-label={tt("codeLabel")} autoFocus />
          <Button type="submit" variant="primary" loading={busy} disabled={code.trim().length < 4}>
            {tt("join")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMode("none")}>
            {tt("cancel")}
          </Button>
        </form>
      )}
    </div>
  );
}
