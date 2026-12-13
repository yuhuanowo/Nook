"use client";

import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { ago, fmtDate, useAdmin } from "./api";
import { KV, Panel, Section } from "./parts";

interface System {
  build: { sha: string | null; time: string | null; node: string; uptimeS: number; env: string };
  db: { ok: boolean; error: string | null; ms: number; applied: number; shipped: number; lastShipped: string | null; lastApplied: number | null };
  gateway: { ok: boolean; base: string; roles: { role: string; model: string | null; label: string | null; source: string; hint?: string; fallback?: string }[]; error?: string; checking?: boolean };
  calendar: {
    byProvider: { provider: string; n: number; failing: number; lastSync: number | null }[];
    errors: { id: string; label: string; provider: string; error: string | null; lastSync: number | null; email: string }[];
  };
  jobs: { counts: Record<string, number>; running: { id: string; title: string; kind: string; progress: number; updatedAt: number; email: string }[] };
  logs: { at: number; level: "error" | "warn"; text: string }[];
}

const ROLE: Record<string, string> = { chat: "聊天", fast: "快速", vision: "看圖（OCR）", embedding: "語意搜尋", image: "生圖", transcription: "語音辨識", speech: "朗讀" };
const up = (s: number) => (s < 3600 ? `${Math.round(s / 60)} 分鐘` : s < 86_400 ? `${(s / 3600).toFixed(1)} 小時` : `${(s / 86_400).toFixed(1)} 天`);

export function SystemSection() {
  const { data: d, error, loading, reload } = useAdmin<System>("/api/admin/system");
  return (
    <Section title="系統" description="這次部署、資料庫、模型閘道、行事曆同步和背景工作的狀態。" onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="這次部署">
              <div className="px-4 py-2">
                <KV k="版本" v={d.build.sha ? d.build.sha.slice(0, 7) : "不明"} mono />
                <KV k="建置時間" v={fmtDate(d.build.time)} />
                <KV k="已執行" v={up(d.build.uptimeS)} />
                <KV k="Node" v={d.build.node} mono />
                <KV k="模式" v={d.build.env} mono />
              </div>
            </Panel>
            <Panel title="資料庫" actions={d.db.ok ? <Badge variant="secondary">正常</Badge> : <Badge variant="destructive">連不上</Badge>}>
              <div className="px-4 py-2">
                <KV k="回應" v={`${d.db.ms} ms`} />
                <KV k="已套用的資料表變更" v={`${d.db.applied} ／ ${d.db.shipped || "?"}`} />
                <KV k="最新一筆" v={d.db.lastShipped ?? "—"} mono />
                {d.db.applied < d.db.shipped && <p className="py-1.5 text-sm text-warning">有 {d.db.shipped - d.db.applied} 筆變更還沒套用：重新啟動伺服器時會自動套用。</p>}
                {d.db.error && <p className="py-1.5 font-mono text-xs text-error">{d.db.error}</p>}
              </div>
            </Panel>
          </div>
          <Panel
            title="模型閘道"
            description={d.gateway.base}
            actions={d.gateway.checking ? <Badge variant="outline">檢查中</Badge> : d.gateway.ok ? <Badge variant="secondary">可以用</Badge> : <Badge variant="destructive">沒有聊天模型</Badge>}
          >
            {d.gateway.error && <p className="px-4 pt-3 font-mono text-xs text-error">{d.gateway.error}</p>}
            {d.gateway.checking && <p className="px-4 py-4 text-sm text-muted-foreground">正在檢查每個模型能不能用（剛啟動時要一點時間），稍後按「重新整理」。</p>}
            <ul className="divide-y divide-border">
              {d.gateway.roles.map((r) => (
                <li key={r.role} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
                  <span className="shrink-0">{ROLE[r.role] ?? r.role}</span>
                  <span className="min-w-0 truncate text-right text-muted-foreground">
                    {r.model ? `${r.label ?? r.model}${r.source === "env" ? "（環境變數指定）" : ""}` : (r.fallback ?? r.hint ?? "沒有可用的模型")}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="行事曆同步">
              <div className="px-4 py-2">
                {d.calendar.byProvider.length === 0 && <p className="py-2 text-sm text-muted-foreground">還沒有人連結行事曆</p>}
                {d.calendar.byProvider.map((c) => (
                  <KV
                    key={c.provider}
                    k={c.provider === "google" ? "Google 行事曆" : "CalDAV（iCloud 等）"}
                    v={`${c.n} 個 · ${c.failing ? `${c.failing} 個出錯` : "都正常"} · 最近同步 ${ago(c.lastSync)}`}
                  />
                ))}
              </div>
              {d.calendar.errors.length > 0 && (
                <ul className="divide-y divide-border border-t border-border">
                  {d.calendar.errors.map((e) => (
                    <li key={e.id} className="px-4 py-2.5">
                      <p className="truncate text-sm">
                        {e.label} <span className="text-muted-foreground">· {e.email}</span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-error">{e.error}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="背景工作" description="讀檔案、辨識、整理（這 24 小時）">
              <div className="px-4 py-2">
                <KV k="進行中" v={d.jobs.counts.running ?? 0} />
                <KV k="完成" v={d.jobs.counts.done ?? 0} />
                <KV k="失敗" v={d.jobs.counts.failed ?? 0} />
                <KV k="停止" v={d.jobs.counts.cancelled ?? 0} />
              </div>
              {d.jobs.running.length > 0 && (
                <ul className="divide-y divide-border border-t border-border">
                  {d.jobs.running.map((j) => (
                    <li key={j.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 truncate">
                        {j.title} <span className="text-muted-foreground">· {j.email}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {Math.round(j.progress * 100)}% · {ago(j.updatedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
          <Panel title="伺服器紀錄" description="最近的警告與錯誤，存在記憶體裡（重新啟動後清空）">
            {d.logs.length ? (
              <div className="max-h-96 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>時間</TableHead>
                      <TableHead>等級</TableHead>
                      <TableHead>內容</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.logs.map((l, i) => (
                      <TableRow key={i}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(l.at)}</TableCell>
                        <TableCell>{l.level === "error" ? <Badge variant="destructive">錯誤</Badge> : <Badge variant="outline">警告</Badge>}</TableCell>
                        <TableCell className="font-mono text-xs break-all">{l.text}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">沒有警告或錯誤</p>
            )}
          </Panel>
        </>
      )}
    </Section>
  );
}
