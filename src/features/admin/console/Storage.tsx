"use client";

import { useState } from "react";
import { Badge, Button, Progress, SegmentedSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { StatCard } from "@yuhuanowo/yunui/patterns";
import { FileText, HardDrive, TriangleAlert } from "lucide-react";
import { act, ago, fmtBytes, fmtDate, useAdmin } from "./api";
import { Panel, Section } from "./parts";

interface Storage {
  files: { id: string; userId: string; email: string; name: string; kind: string; size: number; status: string; error: string | null; pages: number; engines: string[]; createdAt: number }[];
  jobs: { id: string; email: string; title: string; status: string; error: string | null; progress: number; updatedAt: number }[];
  perUser: { userId: string; email: string; bytes: number; n: number; limit: number }[];
  total: { bytes: number; count: number; perUserLimit: number };
}

const KIND: Record<string, string> = { pdf: "PDF", slides: "投影片", doc: "Word", image: "圖片", audio: "錄音", text: "文字" };
const STATUS: Record<string, { label: string; variant: "secondary" | "outline" | "destructive" }> = {
  ready: { label: "可以用", variant: "secondary" },
  processing: { label: "讀取中", variant: "outline" },
  failed: { label: "失敗", variant: "destructive" },
};

export function StorageSection() {
  const [sort, setSort] = useState<"created" | "size">("created");
  const { data: d, error, loading, reload } = useAdmin<Storage>(`/api/admin/storage?sort=${sort}`);
  const run = async (body: unknown, ok: string) => (await act("/api/admin/storage", body, ok)) && reload();
  return (
    <Section title="內容與儲存" description="大家上傳到資料夾的檔案、讀取狀態和用掉的空間。" onReload={reload} loading={loading} error={error} ready={!!d}>
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard compact valueFirst icon={HardDrive} label="用掉的空間" value={fmtBytes(d.total.bytes)} subtext={`每人上限 ${fmtBytes(d.total.perUserLimit)}`} />
            <StatCard compact valueFirst icon={FileText} label="檔案" value={d.total.count} />
            <StatCard compact valueFirst icon={TriangleAlert} label="失敗或卡住的工作" value={d.jobs.length} />
          </div>
          <Panel title="用得最多的人">
            {d.perUser.length ? (
              <ul className="divide-y divide-border">
                {d.perUser.map((u) => (
                  <li key={u.userId} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="w-48 shrink-0 truncate text-sm">{u.email}</span>
                    <Progress value={Math.min(100, (u.bytes / u.limit) * 100)} className="h-1.5 flex-1" aria-label={`${u.email} 用掉的空間`} />
                    <span className="w-36 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                      {fmtBytes(u.bytes)} · {u.n} 個
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">還沒有人上傳</p>
            )}
          </Panel>
          {d.jobs.length > 0 && (
            <Panel title="失敗或卡住的工作" description="卡住 = 超過 10 分鐘沒有進度">
              <ul className="divide-y divide-border">
                {d.jobs.map((j) => (
                  <li key={j.id} className="px-4 py-2.5">
                    <p className="truncate text-sm">
                      {j.title} <span className="text-muted-foreground">· {j.email}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {j.status === "failed" ? (j.error ?? "失敗") : `卡在 ${Math.round(j.progress * 100)}%`} · {ago(j.updatedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel
            title="檔案"
            actions={
              <SegmentedSelect
                options={[
                  { value: "created", label: "最新" },
                  { value: "size", label: "最大" },
                ]}
                value={sort}
                onChange={(v) => setSort(v as "created" | "size")}
              />
            }
          >
            {d.files.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>檔案</TableHead>
                      <TableHead>擁有者</TableHead>
                      <TableHead>狀態</TableHead>
                      <TableHead align="right">大小</TableHead>
                      <TableHead>上傳</TableHead>
                      <TableHead align="right"> </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.files.map((f) => (
                      <TableRow key={f.id} data-file={f.name}>
                        <TableCell>
                          <p className="max-w-64 truncate font-medium">{f.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {KIND[f.kind] ?? f.kind} · {f.pages} 頁{f.engines.length ? ` · ${f.engines.join("、")}` : ""}
                          </p>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{f.email}</TableCell>
                        <TableCell>
                          <Badge variant={STATUS[f.status]?.variant ?? "outline"} title={f.error ?? undefined}>
                            {STATUS[f.status]?.label ?? f.status}
                          </Badge>
                        </TableCell>
                        <TableCell align="right" className="tabular-nums">
                          {fmtBytes(f.size)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(f.createdAt)}</TableCell>
                        <TableCell align="right" className="whitespace-nowrap">
                          {f.status !== "ready" && (
                            <Button size="sm" variant="ghost" onClick={() => void run({ action: "retry", fileId: f.id }, "已重新讀取")}>
                              重讀
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => confirm(`刪除「${f.name}」？`) && void run({ action: "delete", fileId: f.id }, "已刪除檔案")}>
                            刪除
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">還沒有檔案</p>
            )}
          </Panel>
        </>
      )}
    </Section>
  );
}
