"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Copy, DoorOpen, HandHeart, LogOut } from "lucide-react";
import { Avatar, AvatarFallback, Badge, Button, Input, StatusIndicator, Switch, toast } from "@yuhuanowo/yunui";
import { FriendsPane, GroupsPane, useSocial } from "./Social";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { useRoomPrefs, useRoomUi } from "@/features/room/store";
import { RoomCode, type RoomMember } from "@/lib/rooms/protocol";
import { formatTimer } from "@/features/timer/store";
import { SubjectDot } from "@/features/tasks/subjects";
import { useNow } from "@/lib/useNow";
import { sendRoom, useRoomLive } from "./store";
import { Campfire, GroupCard, ReactMenu, RoomFeed } from "./RoomExtras";

const STATE = {
  focus: { status: "online" },
  break: { status: "away" },
  paused: { status: "away" },
  idle: { status: "neutral" },
} as const;

/**
 * A member's own timer, live: a countdown's time left, a stopwatch's time so far, a break's, or just the state.
 * `now` is the server's time (this clock + the skew the room told us).
 */
function memberClock(m: RoomMember, now: number, tt: (k: string, v?: Record<string, string>) => string) {
  if (m.state === "idle") return tt("stateIdle");
  if (m.state === "paused") return tt("statePaused");
  // rounded down: with the network's delay in the skew, rounding up showed 25:01 of a 25-minute focus
  if (m.endsAt) return tt(m.state === "focus" ? "focusLeft" : "breakLeft", { t: formatTimer(Math.max(0, m.endsAt - now), true) });
  if (m.since) return tt(m.state === "focus" ? "focusFor" : "breakFor", { t: formatTimer(Math.max(0, now - m.since), true) });
  return tt(m.state === "focus" ? "stateFocus" : "stateBreak");
}

/** 一起讀: open / join a room, share the link, see who's here. */
export function TogetherPanel() {
  const tt = useTranslations("social");
  const code = useRoomLive((s) => s.code);
  const [tab, setTab] = useState<"room" | "friends" | "groups">("room");
  const incoming = useSocial((s) => s.data?.friends.filter((f) => f.status === "incoming").length ?? 0);
  return (
    <div>
      <PanelHeader
        title={tt("together")}
        tabs={{
          options: [
            { value: "room", label: tt("tabRoom") },
            { value: "friends", label: incoming ? tt("tabFriendsCount", { n: incoming }) : tt("tabFriends") },
            { value: "groups", label: tt("tabGroups") },
          ],
          value: tab,
          onChange: setTab,
        }}
      />
      {/* the fade at the bottom says there is more below (the room's feed, on a small screen or a projector) */}
      <div key={tab} className="nook-swap -mr-2 max-h-[min(64vh,600px,100dvh-300px)] overflow-y-auto [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)] pr-2 pb-7">
        {tab === "room" ? code ? <InRoom code={code} /> : <Lobby /> : tab === "friends" ? <FriendsPane /> : <GroupsPane />}
      </div>
    </div>
  );
}

function Lobby() {
  const tt = useTranslations("social");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [join, setJoin] = useState("");
  const create = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/rooms", { method: "POST" });
      const { code, message } = (await r.json().catch(() => ({}))) as { code?: string; message?: string };
      if (code) router.push(`/r/${code}`);
      else toast.error(tt("roomFailed"), message ?? tt("tryAgain"));
    } catch {
      // offline or the server didn't answer: say so instead of leaving the button spinning
      toast.error(tt("roomFailed"), navigator.onLine ? tt("noServer") : tt("offline"));
    } finally {
      setBusy(false);
    }
  };
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const c = join.trim().toLowerCase().split("/").pop() ?? "";
    if (RoomCode.safeParse(c).success) router.push(`/r/${c}`);
    else toast.error(tt("codeLength"), tt("codeExample"));
  };
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">{tt("openHint")}</p>
      <Button variant="primary" className="w-full" loading={busy} onClick={() => void create()}>
        <DoorOpen className="size-4" />
        {tt("openRoom")}
      </Button>
      <form onSubmit={go} className="mt-3 flex gap-2">
        <Input value={join} onChange={(e) => setJoin(e.target.value)} placeholder={tt("roomInput")} aria-label={tt("roomCode")} />
        <Button type="submit" variant="secondary" disabled={!join.trim()}>
          {tt("join")}
        </Button>
      </form>
      <NameField />
    </div>
  );
}

function InRoom({ code }: { code: string }) {
  const tt = useTranslations("social");
  const router = useRouter();
  const room = useRoomLive((s) => s.room);
  const connected = useRoomLive((s) => s.connected);
  const me = useRoomLive((s) => s.me);
  const link = typeof window !== "undefined" ? `${location.origin}/r/${code}` : `/r/${code}`;
  // you first, then whoever has studied most today
  const members = [...(room?.members ?? [])].sort((a, b) => Number(b.id === me) - Number(a.id === me) || b.todayMs - a.todayMs);
  const skew = useRoomLive((s) => s.skew);
  const now = useNow(1000) + skew;
  const share = useRoomPrefs((s) => s.shareSubject);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(tt("linkCopied"));
    } catch {
      toast.info(tt("copyByHand"), link);
    }
  };

  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">{connected ? tt("peopleInRoom", { n: members.length }) : tt("connecting")}</p>
      <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 py-1.5 pr-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{link.replace(/^https?:\/\//, "")}</span>
        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          <Copy className="size-3.5" />
          {tt("copyLink")}
        </Button>
      </div>

      {room && <Campfire members={room.members} />}
      {room && <GroupCard room={room} me={me} now={now} />}

      <ul aria-label={tt("membersList")} className="-mx-1 mt-3 flex max-h-[min(40vh,320px)] flex-col overflow-y-auto">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted">
            <Avatar className="size-8">
              <AvatarFallback className="text-xs">{Array.from(m.name).slice(-2).join("")}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {m.name}
                {m.id === me && <span className="ml-1.5 text-xs text-muted-foreground">{tt("you")}</span>}
                {m.id === room?.hostId && (
                  <Badge variant="secondary" className="ml-1.5">
                    {tt("host")}
                  </Badge>
                )}
              </p>
              <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                {m.subject && (
                  <>
                    <SubjectDot color={m.subject.color} />
                    <span className="truncate text-foreground">{m.subject.name}</span>
                    <span aria-hidden>·</span>
                  </>
                )}
                <span className="shrink-0">{tt("todayTotal", { n: Math.round(m.todayMs / 60_000) })}</span>
              </p>
            </div>
            <StatusIndicator status={STATE[m.state].status} pulse={m.state === "focus"}>
              <span className="text-xs tabular-nums text-muted-foreground">{memberClock(m, now, tt as never)}</span>
            </StatusIndicator>
            {m.id !== me && <ReactMenu member={m} />}
          </li>
        ))}
      </ul>

      <div className="mt-3 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => void sendRoom({ type: "cheer" }).then((ok) => (ok ? toast.success(tt("cheered")) : toast.info(tt("tryAgain"))))}>
          <HandHeart className="size-4" />
          {tt("cheer")}
        </Button>
        <Button variant="ghost" onClick={() => router.push("/")}>
          <LogOut className="size-4" />
          {tt("leave")}
        </Button>
      </div>
      {room && <RoomFeed feed={room.feed} skew={skew} />}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
        <span className="min-w-0 text-muted-foreground">{tt("shareSubject")}</span>
        <Switch label={tt("shareSubject")} checked={share} onCheckedChange={(v) => useRoomPrefs.getState().set({ shareSubject: v })} />
      </div>
      <NameField />
    </div>
  );
}

/** Your name as others in the room see it; it's edited in one place, Settings → 帳號. */
function NameField() {
  const tt = useTranslations("social");
  const name = useRoomPrefs((s) => s.name);
  return (
    <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3 text-sm">
      <span className="min-w-0 truncate text-muted-foreground">
        {tt("nameHint")}
        <span className="text-foreground">{name}</span>
      </span>
      <Button size="sm" variant="ghost" onClick={() => useRoomUi.getState().setSettings(true, "account")}>
        {tt("rename")}
      </Button>
    </div>
  );
}
