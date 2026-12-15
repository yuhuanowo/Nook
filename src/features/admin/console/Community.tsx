"use client";

import { Badge, Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { act, fmtDate, useAdmin } from "./api";
import { Panel, Section } from "./parts";

interface Community {
  rooms: { code: string; sceneId: string; members: { name: string; state: string }[]; timer: { phase: string; status: string; endsAt: number | null; remainingMs: number; round: number } }[];
  groups: { id: string; name: string; goal: number; code: string; owner: string; ownerEmail: string; members: number }[];
  friendships: { userId: string; friendId: string; status: string; createdAt: number; a: { name: string; email: string }; b: { name: string; email: string } }[];
}

const STATE_KEYS = ["focus", "break", "idle"] as const;
type StateKey = (typeof STATE_KEYS)[number];
const PHASE_KEYS = ["focus", "short", "long"] as const;
type PhaseKey = (typeof PHASE_KEYS)[number];

export function CommunitySection() {
  const t = useTranslations("admin");
  const { data: d, error, loading, reload } = useAdmin<Community>("/api/admin/community");
  const run = async (body: unknown, ok: string) => (await act("/api/admin/community", body, ok)) && reload();
  // the clock the timers count against, refreshed each half minute (reading Date.now() in render isn't pure)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const phase = (p: string) => ((PHASE_KEYS as readonly string[]).includes(p) ? t(`community.phase.${p as PhaseKey}`) : p);
  const state = (s: string) => ((STATE_KEYS as readonly string[]).includes(s) ? t(`community.state.${s as StateKey}`) : s);
  const timerText = (tm: Community["rooms"][number]["timer"]) => {
    if (tm.status !== "running" || !tm.endsAt) return t("community.timerNotStarted", { phase: phase(tm.phase) });
    const m = Math.max(0, Math.round((tm.endsAt - now) / 60_000));
    return t("community.timerLeft", { phase: phase(tm.phase), min: m, round: tm.round + 1 });
  };
  return (
    <Section title={t("nav.community")} description={t("community.description")} onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <Panel title={t("community.rooms.title", { n: d.rooms.length })} description={t("community.rooms.desc")}>
            {d.rooms.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("community.rooms.code")}</TableHead>
                      <TableHead>{t("community.rooms.members")}</TableHead>
                      <TableHead>{t("community.rooms.timer")}</TableHead>
                      <TableHead align="right"> </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.rooms.map((r) => (
                      <TableRow key={r.code} data-room={r.code}>
                        <TableCell className="font-mono">{r.code}</TableCell>
                        <TableCell>{r.members.map((m) => `${m.name}（${state(m.state)}）`).join(t("common.listSep")) || t("community.rooms.nobody")}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{timerText(r.timer)}</TableCell>
                        <TableCell align="right">
                          <Button size="sm" variant="secondary" onClick={() => void run({ action: "closeRoom", code: r.code }, t("community.rooms.closed"))}>
                            {t("community.rooms.close")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("community.rooms.empty")}</p>
            )}
          </Panel>
          <Panel title={t("community.groups.title", { n: d.groups.length })}>
            {d.groups.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("community.groups.name")}</TableHead>
                      <TableHead>{t("community.groups.owner")}</TableHead>
                      <TableHead align="right">{t("community.groups.members")}</TableHead>
                      <TableHead align="right">{t("community.groups.goal")}</TableHead>
                      <TableHead align="right"> </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.groups.map((g) => (
                      <TableRow key={g.id}>
                        <TableCell className="font-medium">{g.name}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {g.owner} · {g.ownerEmail}
                        </TableCell>
                        <TableCell align="right" className="tabular-nums">
                          {g.members}
                        </TableCell>
                        <TableCell align="right" className="tabular-nums">
                          {g.goal ? t("community.groups.goalHours", { h: Math.round(g.goal / 60) }) : "—"}
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => confirm(t("community.groups.confirmDelete", { name: g.name })) && void run({ action: "deleteGroup", id: g.id }, t("community.groups.deleted"))}
                          >
                            {t("community.groups.delete")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("community.groups.empty")}</p>
            )}
          </Panel>
          <Panel title={t("community.friends.title", { n: d.friendships.length })} description={t("community.friends.desc")}>
            {d.friendships.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("community.friends.one")}</TableHead>
                      <TableHead>{t("community.friends.other")}</TableHead>
                      <TableHead>{t("community.friends.status")}</TableHead>
                      <TableHead>{t("community.friends.time")}</TableHead>
                      <TableHead align="right"> </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.friendships.map((f) => (
                      <TableRow key={`${f.userId}:${f.friendId}`}>
                        <TableCell>
                          {f.a.name} <span className="text-muted-foreground">· {f.a.email}</span>
                        </TableCell>
                        <TableCell>
                          {f.b.name} <span className="text-muted-foreground">· {f.b.email}</span>
                        </TableCell>
                        <TableCell>
                          {f.status === "accepted" ? <Badge variant="secondary">{t("community.friends.friends")}</Badge> : <Badge variant="outline">{t("community.friends.pending")}</Badge>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(f.createdAt)}</TableCell>
                        <TableCell align="right">
                          <Button size="sm" variant="ghost" onClick={() => void run({ action: "removeFriendship", userId: f.userId, friendId: f.friendId }, t("community.friends.removed"))}>
                            {t("community.friends.remove")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("community.friends.empty")}</p>
            )}
          </Panel>
        </>
      )}
    </Section>
  );
}
