"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, DoorOpen, HandHeart, LogOut } from "lucide-react";
import { Avatar, AvatarFallback, Button, Input, StatusIndicator, cn, toast } from "@yuhuanowo/yunui";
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
  return code ? <InRoom code={code} /> : <Lobby />;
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
      <h2 className="text-lg font-bold tracking-tight">一起讀</h2>
      <p className="mt-1 mb-4 text-[13px] leading-relaxed text-white/55">
        開一間房間，把連結傳給朋友。大家共用同一個番茄鐘，會以窗外的小燈出現在你的場景裡。不用開鏡頭，也不用註冊。
      </p>
      <Button variant="amber" className="w-full" loading={busy} onClick={() => void create()}>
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
      <div className="mb-1 flex items-baseline justify-between">
        <h2 className="text-lg font-bold tracking-tight">一起讀</h2>
        <span className="text-[13px] text-white/50">{connected ? `${members.length} 人在房間` : "連線中…"}</span>
      </div>
      <div className="mt-2 flex items-center gap-2 rounded-[12px] border border-[var(--nook-line)] bg-white/[.04] py-1.5 pr-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-white/75">{link.replace(/^https?:\/\//, "")}</span>
        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          <Copy className="size-3.5" />
          複製連結
        </Button>
      </div>

      <ul className="mt-3 flex max-h-[min(40vh,320px)] flex-col gap-1.5 overflow-y-auto">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-[12px] px-2 py-1.5">
            <Avatar className="size-8">
              <AvatarFallback className="bg-white/10 text-xs">{m.name.slice(-2)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {m.name}
                {m.id === me && <span className="ml-1.5 text-xs text-white/45">（你）</span>}
                {m.id === room?.hostId && <span className="ml-1.5 text-xs text-[var(--nook-accent)]">開房的人</span>}
              </p>
              <p className="text-xs text-white/50">今天在這裡專注 {Math.round(m.focusedMs / 60_000)} 分鐘</p>
            </div>
            <StatusIndicator status={STATE[m.state].status} pulse={m.state === "focus"}>
              <span className="text-xs text-white/60">{STATE[m.state].label}</span>
            </StatusIndicator>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => void sendRoom({ type: "cheer" }).then(() => toast.success("已經幫大家打氣"))}>
          <HandHeart className="size-4" />
          幫大家打氣
        </Button>
        <Button variant="ghost" className={cn("text-white/70")} onClick={() => router.push("/")}>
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
      className="mt-4 flex items-center gap-2 border-t border-white/[.06] pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = v.trim().slice(0, 24);
        if (n) useRoomPrefs.getState().set({ name: n });
      }}
    >
      <span className="shrink-0 text-[13px] text-white/55">別人看到的名字</span>
      <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && useRoomPrefs.getState().set({ name: v.trim().slice(0, 24) })} aria-label="顯示名稱" maxLength={24} />
    </form>
  );
}
