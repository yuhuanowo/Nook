"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Flame, SmilePlus, Users } from "lucide-react";
import { Badge, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger, IconButton, Progress, SegmentedSelect, cn } from "@yuhuanowo/yunui";
import { formatTimer } from "@/features/timer/store";
import { fmtMinutes } from "@/features/stats/aggregate";
import { REACTIONS, type FeedItem, type RoomMember, type RoomSnapshot } from "@/lib/rooms/protocol";
import { fireLevel, joinGroup, react, startGroup } from "./group";

/** The room's campfire: everyone's focus today, burning brighter as it adds up. */
export function Campfire({ members }: { members: RoomMember[] }) {
  const tt = useTranslations("social");
  const total = Math.round(members.reduce((n, m) => n + m.todayMs, 0) / 60_000);
  const { level, toNext, progress } = fireLevel(total);
  const focusing = members.filter((m) => m.state === "focus").length;
  const lit = focusing > 0 || total > 0;
  return (
    <section data-testid="campfire" data-level={level} className="mt-3 flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
      <span className="grid size-11 shrink-0 place-items-center" role="img" aria-label={tt("fire.aria", { n: level })}>
        <Flame
          className={cn(
            "transition-[width,height,color,opacity] duration-700",
            lit ? "text-warning" : "text-muted-foreground opacity-50",
            ["size-5", "size-6", "size-7", "size-8", "size-9", "size-10"][level],
            focusing > 0 && "motion-safe:animate-pulse",
          )}
          fill={level >= 3 ? "currentColor" : "none"}
          strokeWidth={1.75}
        />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{tt("fire.title")}</p>
        <p className="text-xs text-muted-foreground">{total > 0 ? tt("fire.total", { t: fmtMinutes(total) }) : focusing > 0 ? tt("fire.burning", { n: focusing }) : tt("fire.unlit")}</p>
        {total > 0 && (
          <>
            <Progress value={Math.round(progress * 100)} label={tt("fire.title")} className="mt-1.5 h-1 bg-border" />
            <p className="mt-1 text-[11px] text-muted-foreground">{toNext > 0 ? tt("fire.next", { n: toNext }) : tt("fire.max")}</p>
          </>
        )}
      </div>
    </section>
  );
}

/** 一起開始: start a group focus, or join the one that is running. */
export function GroupCard({ room, me, now }: { room: RoomSnapshot; me: string | null; now: number }) {
  const tt = useTranslations("social");
  const [minutes, setMinutes] = useState("25");
  const [busy, setBusy] = useState(false);
  // a group past its end but not yet swept (the server ends it within a few seconds): as good as none
  const g = room.group && room.group.endsAt > now ? room.group : null;
  if (!g)
    return (
      <section data-testid="group-card" className="mt-3 rounded-xl border border-border px-3 py-2.5">
        <p className="text-sm font-medium">{tt("group.title")}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{tt("group.hint")}</p>
        <div className="mt-2.5 flex items-center gap-2">
          <SegmentedSelect options={["25", "50"].map((v) => ({ value: v, label: tt("group.minutes", { n: v }) }))} value={minutes} onChange={setMinutes} />
          <Button
            variant="primary"
            size="sm"
            className="ml-auto"
            loading={busy}
            onClick={() => {
              setBusy(true);
              void startGroup(Number(minutes)).finally(() => setBusy(false));
            }}
          >
            <Users className="size-4" />
            {tt("group.start")}
          </Button>
        </div>
      </section>
    );
  const inIt = !!me && g.joined.includes(me);
  const left = Math.max(0, g.endsAt - now);
  return (
    <section data-testid="group-card" data-group={g.id} className="mt-3 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2.5">
      <p className="text-sm font-medium">{tt("group.running", { name: g.byName, n: g.minutes })}</p>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">{tt("group.left", { t: formatTimer(left, true) })}</span>
        <span aria-hidden>·</span>
        <span>{tt("group.joined", { n: g.joined.length })}</span>
        {inIt ? (
          <Badge variant="secondary" className="ml-auto">
            {tt("group.inIt")}
          </Badge>
        ) : (
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => void joinGroup(g)}>
            {tt("group.join")}
          </Button>
        )}
      </div>
      <Progress value={Math.round((1 - left / (g.minutes * 60_000)) * 100)} label={tt("group.title")} className="mt-2 h-1 bg-border" />
    </section>
  );
}

/** A few words to one member. */
export function ReactMenu({ member }: { member: RoomMember }) {
  const tt = useTranslations("social");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={tt("react.menu", { name: member.name })} icon={<SmilePlus />} size="sm" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{tt("react.menu", { name: member.name })}</DropdownMenuLabel>
        {REACTIONS.map((k) => (
          <DropdownMenuItem key={k} onSelect={() => void react(member.id, k, member.name)}>
            {tt(`react.${k}`)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const hm = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

/** 房間動態: the last things that happened, newest first. */
export function RoomFeed({ feed, skew }: { feed: FeedItem[]; skew: number }) {
  const tt = useTranslations("social");
  if (!feed.length) return null;
  const line = (f: FeedItem) => {
    switch (f.kind) {
      case "join":
        return tt("feed.join", { name: f.name });
      case "leave":
        return tt("feed.leave", { name: f.name });
      case "focus":
        return f.subject ? tt("feed.focusSubject", { name: f.name, subject: f.subject }) : tt("feed.focus", { name: f.name });
      case "done":
        return f.subject ? tt("feed.doneSubject", { name: f.name, n: f.minutes ?? 0, subject: f.subject }) : tt("feed.done", { name: f.name, n: f.minutes ?? 0 });
      case "group-start":
        return tt("feed.groupStart", { name: f.name, n: f.minutes ?? 0 });
      case "group-done":
        return tt("feed.groupDone", { n: f.n ?? 0, m: f.minutes ?? 0 });
    }
  };
  return (
    <section className="mt-4 border-t border-border pt-3">
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{tt("feed.title")}</p>
      <ul data-testid="room-feed" aria-label={tt("feed.title")} className="flex flex-col gap-1">
        {[...feed]
          .reverse()
          .slice(0, 8)
          .map((f) => (
            <li key={f.id} className="flex gap-2 text-xs">
              <span className="shrink-0 text-muted-foreground tabular-nums">{hm(f.at - skew)}</span>
              <span className={cn("min-w-0", (f.kind === "done" || f.kind === "group-done") && "text-foreground")}>{line(f)}</span>
            </li>
          ))}
      </ul>
    </section>
  );
}
