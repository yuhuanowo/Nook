"use client";

import { AudioLines, Brain, Eye, ImageIcon, MessageSquare, Mic, Trash2, Zap } from "lucide-react";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/ai";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { Badge, Button, IconButton, SegmentedSelect } from "@yuhuanowo/yunui";
import { SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { useCached, writeCache } from "@/lib/cache";
import { dayKey } from "@/lib/db/types";
import { useChat, type NudgeLevel, type Permission } from "./chat";

/** Settings → 帳號: how the companion behaves, and everything it keeps about you (visible and erasable). */

const LEVELS: { value: NudgeLevel; label: string }[] = [
  { value: "quiet", label: "安靜" },
  { value: "sometimes", label: "偶爾" },
  { value: "often", label: "常常" },
];
const LEVEL_HINT: Record<NudgeLevel, string> = {
  quiet: "它只在你找它時說話。",
  sometimes: "專注完、晚上回顧、考試快到了還沒計畫時說一句（一天最多幾次，半小時最多一次）。",
  often: "也會在休息太久、完成計畫裡的事時說一句。",
};
const PERMS: { value: Permission; label: string }[] = [
  { value: "ask", label: "大改動先問" },
  { value: "auto", label: "放手做" },
  { value: "plan", label: "只給建議" },
];

export function CompanionBehaviour() {
  const level = useChat((s) => s.nudgeLevel);
  const permission = useChat((s) => s.permission);
  return (
    <SettingsGroup title="讀書夥伴">
      <SettingRow title="主動說話" description={LEVEL_HINT[level]} control={<SegmentedSelect options={LEVELS} value={level} onChange={(v) => useChat.getState().set({ nudgeLevel: v })} />} />
      <SettingRow
        title="可以動手到什麼程度"
        description={permission === "plan" ? "只查資料、提建議，不改你的任何東西。" : permission === "auto" ? "直接做，做完可以復原；上網前還是會問。" : "一次改很多任務、排計畫、上網前會先問你。"}
        control={<SegmentedSelect options={PERMS} value={permission} onChange={(v) => useChat.getState().set({ permission: v })} />}
      />
    </SettingsGroup>
  );
}

interface RoleInfo {
  role: "chat" | "fast" | "vision" | "embedding" | "image" | "transcription" | "speech";
  model: string | null;
  label: string | null;
  source: "env" | "found" | "missing";
  hint?: string;
  fallback?: string;
  failed?: { model: string; label: string; reason: string }[];
}
const ROLE: Record<RoleInfo["role"], { title: string; does: string; icon: typeof Zap }> = {
  chat: { title: "聊天", does: "跟你對話、排計畫、出題", icon: MessageSquare },
  fast: { title: "快速", does: "取標題、主動提醒、整理記憶", icon: Zap },
  vision: { title: "看圖（OCR）", does: "讀掃描講義和筆記照片；沒有模型時在伺服器上用 Tesseract", icon: Eye },
  embedding: { title: "語意搜尋", does: "按意思找資料和以前的對話", icon: Brain },
  image: { title: "生圖", does: "替複習包畫示意圖（會先問你）", icon: ImageIcon },
  transcription: { title: "語音辨識", does: "把上課錄音轉成逐字稿", icon: Mic },
  speech: { title: "朗讀", does: "唸單字卡和答案", icon: AudioLines },
};

/** Which model does what, from the gateway; a missing one says so and what to add. */
export function CompanionModels() {
  const { value } = useCached<{ roles: RoleInfo[] }>("account.companion-roles.v1", () => fetch("/api/agent/roles").then((r) => (r.ok ? (r.json() as Promise<{ roles: RoleInfo[] }>) : undefined)));
  if (!value?.roles?.length) return null;
  return (
    <SettingsGroup title="夥伴用的模型" footer="從閘道的模型清單自動找；每一項都能用環境變數指定（見部署說明）。">
      <ul className="divide-y divide-border" aria-label="模型分工">
        {value.roles.map((r) => {
          const R = ROLE[r.role];
          return (
            <li key={r.role} className="flex items-start gap-3 py-2.5 text-sm">
              <IconTile size={32}>
                <R.icon />
              </IconTile>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{R.title}</p>
                <p className="text-xs text-muted-foreground">{R.does}</p>
                {!r.model && r.failed?.length ? <p className="mt-1 text-xs text-muted-foreground">{r.failed.map((f) => `${f.label}：${f.reason}`).join("；")}</p> : null}
                {!r.model && !r.fallback && r.hint && !r.failed?.length && <p className="mt-1 text-xs text-muted-foreground">{r.hint}</p>}
              </div>
              {r.model ? (
                <span className="flex max-w-[45%] shrink-0 items-center gap-2 text-xs">
                  <ModelAvatar developer={getModelDeveloperId(r.model, r.label ?? undefined)} provider={getModelDeveloperId(r.model, r.label ?? undefined)} size={18} />
                  <span className="truncate">{r.label}</span>
                </span>
              ) : (
                <Badge variant="outline" className="shrink-0 text-[11px] text-muted-foreground">
                  {r.role === "vision" ? "本機辨識" : r.role === "speech" ? "用瀏覽器的聲音" : r.role === "image" || r.role === "transcription" ? "暫停使用" : "沒有可用的模型"}
                </Badge>
              )}
            </li>
          );
        })}
      </ul>
    </SettingsGroup>
  );
}

interface Memory {
  items: { key: string; value: string; kind: "fact" | "preference" | "goal"; updatedAt: number }[];
  episodes: { id: string; day: string; summary: string; mood: string }[];
  plan: { goal: string; until: string; planned: number; done: number; behind: unknown[] } | null;
  followups: { id: string; why: string; at: number | null }[];
}
const KIND: Record<Memory["items"][number]["kind"], string> = { fact: "事實", preference: "偏好", goal: "目標" };

export function CompanionMemory() {
  const { value: m } = useCached<Memory>("account.companion-memory.v2", () => fetch(`/api/agent/memory?today=${dayKey()}`).then((r) => (r.ok ? (r.json() as Promise<Memory>) : undefined)));
  const del = async (q: string) => {
    const r = await fetch(`/api/agent/memory?today=${dayKey()}${q ? `&${q}` : ""}`, { method: "DELETE" });
    if (r.ok) writeCache("account.companion-memory.v2", (await r.json()) as Memory);
  };
  if (!m) return null;
  const empty = !m.items.length && !m.episodes.length && !m.plan && !m.followups.length;
  return (
    <SettingsGroup
      title="讀書夥伴記得的事"
      footer="它從對話裡記下這些（對話安靜一陣子後會整理一次）。刪掉的事它就不會再用。"
      action={
        !empty ? (
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => void del("")}>
            全部忘掉
          </Button>
        ) : undefined
      }
    >
      {empty && <p className="py-3 text-sm text-muted-foreground">還沒有。跟夥伴說你的考試日期、科系或讀書習慣，它會記下來，下次直接用上。</p>}
      {m.items.length > 0 && (
        <ul className="divide-y divide-border" aria-label="記得的事">
          {m.items.map((x) => (
            <li key={x.key} className="flex items-start gap-2 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                    {KIND[x.kind] ?? x.kind}
                  </Badge>
                  {x.key}
                </p>
                <p className="break-words">{x.value}</p>
              </div>
              <IconButton label={`忘掉「${x.key}」`} icon={<Trash2 />} onClick={() => void del(`key=${encodeURIComponent(x.key)}`)} />
            </li>
          ))}
        </ul>
      )}
      {m.plan && (
        <div className="flex items-start gap-2 border-t border-border py-2.5 text-sm">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">讀書計畫（到 {m.plan.until}）</p>
            <p>{m.plan.goal}</p>
            <p className="text-xs text-muted-foreground">
              到今天排了 {m.plan.planned} 分，讀了 {m.plan.done} 分{m.plan.behind.length ? ` · 落後 ${m.plan.behind.length} 項` : ""}
            </p>
          </div>
          <IconButton label="刪掉計畫" icon={<Trash2 />} onClick={() => void del("plan=1")} />
        </div>
      )}
      {m.followups.length > 0 && (
        <div className="border-t border-border py-2.5 text-sm">
          <p className="text-xs text-muted-foreground">說好要回頭問的</p>
          <ul className="mt-1 space-y-1">
            {m.followups.map((f) => (
              <li key={f.id} className="text-sm">
                {f.why}
                {f.at ? (
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    · {new Date(f.at).toLocaleString("zh-TW", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      {m.episodes.length > 0 && (
        <div className="border-t border-border py-2.5">
          <p className="pb-1 text-xs text-muted-foreground">聊過的事</p>
          <ul className="divide-y divide-border/60" aria-label="聊過的事">
            {m.episodes.slice(0, 12).map((e) => (
              <li key={e.id} className="flex items-start gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    {e.day}
                    {e.mood ? ` · ${e.mood}` : ""}
                  </p>
                  <p className="break-words">{e.summary}</p>
                </div>
                <IconButton label={`刪掉 ${e.day} 的紀錄`} icon={<Trash2 />} onClick={() => void del(`episode=${e.id}`)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </SettingsGroup>
  );
}
