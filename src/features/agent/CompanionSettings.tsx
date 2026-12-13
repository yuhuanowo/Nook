"use client";

import { AudioLines, Brain, Eye, ImageIcon, MessageSquare, Mic, Zap } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { MemoryItem, MemoryList, ModelAvatar, ModelManagerCard, getModelDeveloperId } from "@yuhuanowo/yunui/ai";
import { Badge, Button, SegmentedSelect } from "@yuhuanowo/yunui";
import { IconTile, PageEmptyState, SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { useCached, writeCache } from "@/lib/cache";
import { dayKey } from "@/lib/db/types";
import { useChat, type NudgeLevel, type Permission } from "./chat";

/** Settings → Account: how the companion behaves, and everything it keeps about you (visible and erasable). */

const LEVELS: NudgeLevel[] = ["quiet", "sometimes", "often"];
const PERMS: Permission[] = ["ask", "auto", "plan"];

export function CompanionBehaviour() {
  const t = useTranslations("companion");
  const level = useChat((s) => s.nudgeLevel);
  const permission = useChat((s) => s.permission);
  return (
    <SettingsGroup title={t("settings.behaviour.title")}>
      <SettingRow
        title={t("settings.nudge.title")}
        description={t(`settings.levelHint.${level}`)}
        control={<SegmentedSelect options={LEVELS.map((v) => ({ value: v, label: t(`settings.level.${v}`) }))} value={level} onChange={(v) => useChat.getState().set({ nudgeLevel: v })} />}
      />
      <SettingRow
        title={t("settings.perm.title")}
        description={t(`settings.perm.${permission}Hint`)}
        control={<SegmentedSelect options={PERMS.map((v) => ({ value: v, label: t(`settings.perm.${v}`) }))} value={permission} onChange={(v) => useChat.getState().set({ permission: v })} />}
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
const ROLE_ICON: Record<RoleInfo["role"], typeof Zap> = {
  chat: MessageSquare,
  fast: Zap,
  vision: Eye,
  embedding: Brain,
  image: ImageIcon,
  transcription: Mic,
  speech: AudioLines,
};

/** Which model does what, from the gateway; a missing one says so and what to add. */
export function CompanionModels() {
  const t = useTranslations("companion");
  const { value } = useCached<{ roles: RoleInfo[] }>("account.companion-roles.v1", () => fetch("/api/agent/roles").then((r) => (r.ok ? (r.json() as Promise<{ roles: RoleInfo[] }>) : undefined)));
  if (!value?.roles?.length) return null;
  return (
    <SettingsGroup title={t("settings.models.title")} footer={t("settings.models.footer")}>
      <ul className="divide-y divide-border" aria-label={t("settings.models.aria")}>
        {value.roles.map((r) => {
          const Icon = ROLE_ICON[r.role];
          return (
            <li key={r.role}>
              <ModelManagerCard
                variant="row"
                className="items-start py-2.5"
                icon={
                  <IconTile size={32}>
                    <Icon />
                  </IconTile>
                }
                name={<span className="font-medium">{t(`settings.models.role.${r.role}.title`)}</span>}
                ids={
                  <span className="flex w-full flex-col gap-1">
                    <span>{t(`settings.models.role.${r.role}.does`)}</span>
                    {!r.model && r.failed?.length ? <span>{r.failed.map((f) => t("settings.models.reason", { label: f.label, reason: f.reason })).join(t("settings.models.sep"))}</span> : null}
                    {!r.model && !r.fallback && r.hint && !r.failed?.length && <span>{r.hint}</span>}
                  </span>
                }
                selectSlot={
                  r.model ? (
                    <span className="flex max-w-[11rem] items-center gap-2 text-xs">
                      <ModelAvatar developer={getModelDeveloperId(r.model, r.label ?? undefined)} provider={getModelDeveloperId(r.model, r.label ?? undefined)} size={18} />
                      <span className="truncate">{r.label}</span>
                    </span>
                  ) : (
                    <Badge variant="outline" className="shrink-0 text-[11px] text-muted-foreground">
                      {r.role === "vision"
                        ? t("settings.models.local")
                        : r.role === "speech"
                          ? t("settings.models.browserVoice")
                          : r.role === "image" || r.role === "transcription"
                            ? t("settings.models.paused")
                            : t("settings.models.none")}
                    </Badge>
                  )
                }
              />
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
export function CompanionMemory() {
  const t = useTranslations("companion");
  const format = useFormatter();
  const { value: m } = useCached<Memory>("account.companion-memory.v2", () => fetch(`/api/agent/memory?today=${dayKey()}`).then((r) => (r.ok ? (r.json() as Promise<Memory>) : undefined)));
  const del = async (q: string) => {
    const r = await fetch(`/api/agent/memory?today=${dayKey()}${q ? `&${q}` : ""}`, { method: "DELETE" });
    if (r.ok) writeCache("account.companion-memory.v2", (await r.json()) as Memory);
  };
  if (!m) return null;
  const empty = !m.items.length && !m.episodes.length && !m.plan && !m.followups.length;
  return (
    <SettingsGroup
      title={t("settings.memory.title")}
      footer={t("settings.memory.footer")}
      action={
        !empty ? (
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => void del("")}>
            {t("settings.memory.forgetAll")}
          </Button>
        ) : undefined
      }
    >
      {empty && <PageEmptyState compact icon={Brain} title={t("settings.memory.emptyTitle")} description={t("settings.memory.emptyDesc")} />}
      {m.items.length > 0 && (
        <MemoryList ariaLabel={t("settings.memory.list")}>
          {m.items.map((x) => (
            <MemoryItem
              key={x.key}
              kind={t(`settings.memory.kind.${x.kind}`)}
              title={x.key}
              value={x.value}
              onForget={() => void del(`key=${encodeURIComponent(x.key)}`)}
              forgetLabel={t("settings.memory.forget", { key: x.key })}
            />
          ))}
        </MemoryList>
      )}
      {m.plan && (
        <div className="border-t border-border">
          <MemoryItem
            title={t("settings.memory.planTitle", { until: m.plan.until })}
            value={m.plan.goal}
            meta={`${t("settings.memory.planMeta", { planned: m.plan.planned, done: m.plan.done })}${m.plan.behind.length ? t("settings.memory.planBehind", { count: m.plan.behind.length }) : ""}`}
            onForget={() => void del("plan=1")}
            forgetLabel={t("settings.memory.deletePlan")}
          />
        </div>
      )}
      {m.followups.length > 0 && (
        <div className="border-t border-border py-2.5 text-sm">
          <p className="text-xs text-muted-foreground">{t("settings.memory.followups")}</p>
          <MemoryList>
            {m.followups.map((f) => (
              <MemoryItem
                key={f.id}
                title={f.at ? format.dateTime(new Date(f.at), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : t("settings.memory.promised")}
                value={f.why}
                className="py-2"
              />
            ))}
          </MemoryList>
        </div>
      )}
      {m.episodes.length > 0 && (
        <div className="border-t border-border py-2.5">
          <p className="pb-1 text-xs text-muted-foreground">{t("settings.memory.episodes")}</p>
          <MemoryList ariaLabel={t("settings.memory.episodes")} className="divide-border/60">
            {m.episodes.slice(0, 12).map((e) => (
              <MemoryItem
                key={e.id}
                title={`${e.day}${e.mood ? ` · ${e.mood}` : ""}`}
                value={e.summary}
                className="py-2"
                onForget={() => void del(`episode=${e.id}`)}
                forgetLabel={t("settings.memory.deleteEpisode", { day: e.day })}
              />
            ))}
          </MemoryList>
        </div>
      )}
    </SettingsGroup>
  );
}
