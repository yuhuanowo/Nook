"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, DoorOpen, HandHeart, LogOut } from "lucide-react";
import { Avatar, AvatarFallback, Badge, Button, Input, Label, SegmentedSelect, StatusIndicator, toast } from "@yuhuanowo/yunui";
import { FriendsPane, GroupsPane, useSocial } from "./Social";
import { PanelHeader } from "@/features/room/panels/PanelHeader";
import { useRoomPrefs } from "@/features/room/store";
import { RoomCode } from "@/lib/rooms/protocol";
import { clientId, sendRoom, useRoomLive } from "./store";

const STATE = {
  focus: { label: "專注中", status: "online" },
  break: { label: "休息中", status: "away" },
  idle: { label: "在房間", status: "neutral" },
} as const;

/** 一起讀: open / join a room, share the link, see who's here. */
export function TogetherPanel() {
  const code = useRoomLive((s) => s.code);
  const [tab, setTab] = useState<"room" | "friends" | "groups">("room");
  const incoming = useSocial((s) => s.data?.friends.filter((f) => f.status === "incoming").length ?? 0);
  return (
    <div>
      <PanelHeader title="一起讀" />
      <SegmentedSelect
        className="mb-4 w-full"
        options={[
          { value: "room", label: "房間" },
          { value: "friends", label: incoming ? `朋友（${incoming}）` : "朋友" },
          { value: "groups", label: "群組" },
        ]}
        value={tab}
        onChange={(v) => setTab(v as typeof tab)}
      />
      <div key={tab} className="nook-swap -mr-2 max-h-[min(56vh,520px)] overflow-y-auto pr-2">
        {tab === "room" ? code ? <InRoom code={code} /> : <Lobby /> : tab === "friends" ? <FriendsPane /> : <GroupsPane />}
      </div>
    </div>
  );
}

function Lobby() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [join, setJoin] = useState("");
  const create = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/rooms", { method: "POST" });
      const { code } = (await r.json()) as { code?: string };
      if (code) router.push(`/r/${code}`);
      else toast.error("開房間失敗，請再試一次");
    } finally {
      setBusy(false);
    }
  };
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const c = join.trim().toLowerCase().split("/").pop() ?? "";
    if (RoomCode.safeParse(c).success) router.push(`/r/${c}`);
    else toast.error("房間碼是 6 個字", "例如 k7m2qx，或直接貼上邀請連結");
  };
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">開一間房，把連結傳給朋友，大家跟著同一個番茄鐘讀。</p>
      <Button variant="primary" className="w-full" loading={busy} onClick={() => void create()}>
        <DoorOpen className="size-4" />
        開一間房間
      </Button>
      <form onSubmit={go} className="mt-3 flex gap-2">
        <Input value={join} onChange={(e) => setJoin(e.target.value)} placeholder="房間碼或邀請連結" aria-label="房間碼" />
        <Button type="submit" variant="secondary" disabled={!join.trim()}>
          加入
        </Button>
      </form>
      <NameField />
    </div>
  );
}

function InRoom({ code }: { code: string }) {
  const router = useRouter();
  const room = useRoomLive((s) => s.room);
  const connected = useRoomLive((s) => s.connected);
  const me = clientId();
  const link = typeof window !== "undefined" ? `${location.origin}/r/${code}` : `/r/${code}`;
  const members = [...(room?.members ?? [])].sort((a, b) => Number(b.id === me) - Number(a.id === me) || b.focusedMs - a.focusedMs);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("已複製邀請連結");
    } catch {
      toast.info("請手動複製", link);
    }
  };

  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">{connected ? `${members.length} 人在房間` : "連線中…"}</p>
      <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 py-1.5 pr-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{link.replace(/^https?:\/\//, "")}</span>
        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          <Copy className="size-3.5" />
          複製連結
        </Button>
      </div>

      <ul className="-mx-1 mt-3 flex max-h-[min(40vh,320px)] flex-col overflow-y-auto">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted">
            <Avatar className="size-8">
              <AvatarFallback className="text-xs">{m.name.slice(-2)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {m.name}
                {m.id === me && <span className="ml-1.5 text-xs text-muted-foreground">你</span>}
                {m.id === room?.hostId && (
                  <Badge variant="secondary" className="ml-1.5">
                    房主
                  </Badge>
                )}
              </p>
              <p className="text-xs text-muted-foreground">專注 {Math.round(m.focusedMs / 60_000)} 分鐘</p>
            </div>
            <StatusIndicator status={STATE[m.state].status} pulse={m.state === "focus"}>
              <span className="text-xs text-muted-foreground">{STATE[m.state].label}</span>
            </StatusIndicator>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => void sendRoom({ type: "cheer" }).then(() => toast.success("已經幫大家打氣"))}>
          <HandHeart className="size-4" />
          幫大家打氣
        </Button>
        <Button variant="ghost" onClick={() => router.push("/")}>
          <LogOut className="size-4" />
          離開
        </Button>
      </div>
      <NameField />
    </div>
  );
}

function NameField() {
  const name = useRoomPrefs((s) => s.name);
  const [v, setV] = useState(name);
  return (
    <form
      className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = v.trim().slice(0, 24);
        if (n) useRoomPrefs.getState().set({ name: n });
      }}
    >
      <Label htmlFor="nook-name">你的名字</Label>
      <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && useRoomPrefs.getState().set({ name: v.trim().slice(0, 24) })} id="nook-name" maxLength={24} />
    </form>
  );
}
