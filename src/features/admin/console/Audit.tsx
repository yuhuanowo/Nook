"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { fmtDate, useAdmin } from "./api";
import { Section } from "./parts";

interface Entry {
  id: string;
  at: number;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  targetLabel: string | null;
  detail: Record<string, unknown> | null;
}

export const ACTIONS: Record<string, string> = {
  "session.revoke": "登出一個裝置",
  "session.revokeAll": "登出所有裝置",
  "user.ban": "停用帳號",
  "user.unban": "恢復帳號",
  "user.setRole": "改角色",
  "user.delete": "刪除帳號",
  "quota.reset": "重設夥伴額度",
  "room.close": "關閉讀書房",
  "group.delete": "刪除群組",
  "friendship.remove": "移除好友關係",
  "file.retry": "重新讀取檔案",
  "file.delete": "刪除檔案",
  "settings.update": "改網站設定",
  "companion.settings": "改夥伴設定",
  "companion.limits": "改個人夥伴額度",
};

const SETTINGS: Record<string, string> = {
  registrationOpen: "開放註冊",
  emailLogin: "Email 登入",
  announcement: "公告",
  maintenance: "維護通知",
  defaultSceneId: "預設場景",
  defaultHomeWidgets: "預設小工具",
};

function describe(e: Entry) {
  const d = e.detail ?? {};
  if (e.action === "user.ban") return [d.reason ? `原因：${d.reason}` : null, d.days ? `${d.days} 天` : "沒有期限"].filter(Boolean).join(" · ");
  if (e.action === "user.setRole") return d.role === "admin" ? "改成管理員" : "改成一般";
  if (e.action === "settings.update")
    return Object.keys(d)
      .map((k) => SETTINGS[k] ?? k)
      .join("、");
  if (e.action === "companion.settings")
    return Object.entries(d)
      .map(([k, v]) =>
        k === "models"
          ? v === "all"
            ? "開放全部模型"
            : `開放 ${v} 個模型`
          : k === "defaultModel"
            ? `預設 ${v}`
            : k === "fastModel"
              ? `快速 ${v ?? "自動"}`
              : k === "dailyTurns"
                ? `每天 ${v} 次`
                : k === "dailyUsd"
                  ? `每天 US$${v}`
                  : k,
      )
      .join(" · ");
  if (e.action === "companion.limits")
    return Object.entries(d)
      .map(([k, v]) =>
        k === "blocked" ? (v ? "暫停" : "恢復") : k === "limitTurns" ? (v == null ? "次數用預設" : `每天 ${v} 次`) : k === "limitUsd" ? (v == null ? "花費用預設" : `每天 US$${v}`) : k,
      )
      .join(" · ");
  return "";
}

export function AuditSection() {
  const { data, error, loading, reload } = useAdmin<{ entries: Entry[] }>("/api/admin/audit?limit=200");
  return (
    <Section title="稽核紀錄" description="每一個管理動作：誰、什麼時候、做了什麼、對誰。" onReload={reload} loading={loading} error={error} ready={!!data}>
      <div className="card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>時間</TableHead>
              <TableHead>管理員</TableHead>
              <TableHead>動作</TableHead>
              <TableHead>對象</TableHead>
              <TableHead>細節</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.entries ?? []).map((e) => (
              <TableRow key={e.id} data-audit={e.action}>
                <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(e.at)}</TableCell>
                <TableCell className="whitespace-nowrap">{e.actorEmail}</TableCell>
                <TableCell className="whitespace-nowrap">{ACTIONS[e.action] ?? e.action}</TableCell>
                <TableCell className="max-w-56 truncate text-muted-foreground">{e.targetLabel ?? e.targetId ?? "—"}</TableCell>
                <TableCell className="max-w-72 truncate text-muted-foreground">{describe(e) || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data && data.entries.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">還沒有管理動作</p>}
      </div>
    </Section>
  );
}
