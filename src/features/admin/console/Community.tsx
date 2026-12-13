"use client";

import { Badge, Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { act, fmtDate, useAdmin } from "./api";
import { Panel, Section } from "./parts";

interface Community {
  rooms: { code: string; sceneId: string; members: { name: string; state: string }[]; timer: { phase: string; status: string; endsAt: number | null; remainingMs: number; round: number } }[];
  groups: { id: string; name: string; goal: number; code: string; owner: string; ownerEmail: string; members: number }[];
  friendships: { userId: string; friendId: string; status: string; createdAt: number; a: { name: string; email: string }; b: { name: string; email: string } }[];
}

const PHASE: Record<string, string> = { focus: "專注", short: "短休息", long: "長休息" };
const STATE: Record<string, string> = { focus: "專注中", break: "休息", idle: "閒著" };
const timerText = (t: Community["rooms"][number]["timer"]) => {
  if (t.status !== "running" || !t.endsAt) return `${PHASE[t.phase] ?? t.phase} · 還沒開始`;
  const m = Math.max(0, Math.round((t.endsAt - Date.now()) / 60_000));
  return `${PHASE[t.phase] ?? t.phase} · 剩 ${m} 分 · 第 ${t.round + 1} 輪`;
};

export function CommunitySection() {
  const { data: d, error, loading, reload } = useAdmin<Community>("/api/admin/community");
  const run = async (body: unknown, ok: string) => (await act("/api/admin/community", body, ok)) && reload();
  return (
    <Section title="讀書房與社群" description="現在開著的讀書房、群組和好友關係。" onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <Panel title={`開著的讀書房（${d.rooms.length}）`} description="伺服器記憶體裡的即時房間；關閉後裡面的人會回到自己的房間。">
            {d.rooms.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>房號</TableHead>
                      <TableHead>成員</TableHead>
                      <TableHead>計時</TableHead>
                      <TableHead align="right"> </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.rooms.map((r) => (
                      <TableRow key={r.code} data-room={r.code}>
                        <TableCell className="font-mono">{r.code}</TableCell>
                        <TableCell>{r.members.map((m) => `${m.name}（${STATE[m.state] ?? m.state}）`).join("、") || "沒有人"}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{timerText(r.timer)}</TableCell>
                        <TableCell align="right">
                          <Button size="sm" variant="secondary" onClick={() => void run({ action: "closeRoom", code: r.code }, "已關閉讀書房")}>
                            關閉
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">現在沒有開著的讀書房</p>
            )}
          </Panel>
          <Panel title={`群組（${d.groups.length}）`}>
            {d.groups.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>名稱</TableHead>
                      <TableHead>建立的人</TableHead>
                      <TableHead align="right">人數</TableHead>
                      <TableHead align="right">每週目標</TableHead>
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
                          {g.goal ? `${Math.round(g.goal / 60)} 小時` : "—"}
                        </TableCell>
                        <TableCell align="right">
                          <Button size="sm" variant="ghost" onClick={() => confirm(`刪除群組「${g.name}」？`) && void run({ action: "deleteGroup", id: g.id }, "已刪除群組")}>
                            刪除
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">還沒有群組</p>
            )}
          </Panel>
          <Panel title={`好友關係（${d.friendships.length}）`} description="已成為好友的，和還在等對方確認的邀請。">
            {d.friendships.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>一方</TableHead>
                      <TableHead>另一方</TableHead>
                      <TableHead>狀態</TableHead>
                      <TableHead>時間</TableHead>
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
                        <TableCell>{f.status === "accepted" ? <Badge variant="secondary">好友</Badge> : <Badge variant="outline">邀請中</Badge>}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(f.createdAt)}</TableCell>
                        <TableCell align="right">
                          <Button size="sm" variant="ghost" onClick={() => void run({ action: "removeFriendship", userId: f.userId, friendId: f.friendId }, "已移除")}>
                            移除
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">還沒有好友關係</p>
            )}
          </Panel>
        </>
      )}
    </Section>
  );
}
