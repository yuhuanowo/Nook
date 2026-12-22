"use client";

import { AudioLines, Brain, Eye, FileDown, ImageIcon, MessageSquare, Mic, Sparkles, Trash2, Upload, Zap } from "lucide-react";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { MemoryGroup, MemoryItem, ModelManagerCard } from "@yuhuanowo/yunui/ai";
import { ModelAvatar, getModelDeveloperId } from "@yuhuanowo/yunui/model";
import { Badge, Button, IconButton, SegmentedSelect, Switch, toast } from "@yuhuanowo/yunui";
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
        stack
        title={t("settings.nudge.title")}
        description={t(`settings.levelHint.${level}`)}
        control={<SegmentedSelect options={LEVELS.map((v) => ({ value: v, label: t(`settings.level.${v}`) }))} value={level} onChange={(v) => useChat.getState().set({ nudgeLevel: v })} />}
      />
      <SettingRow
        stack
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
/** how long "forget" can still be taken back before the server is told */
const UNDO_MS = 6000;
const KIND_ORDER = ["preference", "goal", "fact"] as const;

export function CompanionMemory() {
  const t = useTranslations("companion");
  const format = useFormatter();
  const { value: m } = useCached<Memory>("account.companion-memory.v2", () => fetch(`/api/agent/memory?today=${dayKey()}`).then((r) => (r.ok ? (r.json() as Promise<Memory>) : undefined)));
  // forgotten here at once; the server hears about it only when the undo time is up
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const del = async (q: string) => {
    const r = await fetch(`/api/agent/memory?today=${dayKey()}${q ? `&${q}` : ""}`, { method: "DELETE" });
    if (r.ok) writeCache("account.companion-memory.v2", (await r.json()) as Memory);
  };
  const forget = (id: string, q: string, message: string) => {
    let undone = false;
    const set = (f: (s: Set<string>) => void) =>
      setHidden((cur) => {
        const n = new Set(cur);
        f(n);
        return n;
      });
    set((s) => s.add(id));
    toast.undo(
      message,
      () => {
        undone = true;
        set((s) => s.delete(id));
      },
      { label: t("settings.memory.undo"), duration: UNDO_MS },
    );
    window.setTimeout(() => {
      if (!undone) void del(q).finally(() => set((s) => s.delete(id)));
    }, UNDO_MS);
  };
  if (!m) return null;
  const all = hidden.has("all");
  const items = all ? [] : m.items.filter((x) => !hidden.has(`key:${x.key}`));
  const episodes = all ? [] : m.episodes.filter((e) => !hidden.has(`episode:${e.id}`));
  const plan = all || hidden.has("plan") ? null : m.plan;
  const followups = all ? [] : m.followups;
  const empty = !items.length && !episodes.length && !plan && !followups.length;
  return (
    <SettingsGroup
      title={t("settings.memory.title")}
      footer={t("settings.memory.footer")}
      action={
        !empty ? (
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => forget("all", "", t("settings.memory.forgottenAll"))}>
            {t("settings.memory.forgetAll")}
          </Button>
        ) : undefined
      }
    >
      {empty && <PageEmptyState compact icon={Brain} title={t("settings.memory.emptyTitle")} description={t("settings.memory.emptyDesc")} />}
      {KIND_ORDER.map((kind) => {
        const rows = items.filter((x) => x.kind === kind);
        return (
          rows.length > 0 && (
            <MemoryGroup key={kind} label={t(`settings.memory.kind.${kind}`)}>
              {rows.map((x) => (
                <MemoryItem
                  key={x.key}
                  value={x.value}
                  title={x.key}
                  onForget={() => forget(`key:${x.key}`, `key=${encodeURIComponent(x.key)}`, t("settings.memory.forgotten", { key: x.key }))}
                  forgetLabel={t("settings.memory.forget", { key: x.key })}
                />
              ))}
            </MemoryGroup>
          )
        );
      })}
      {plan && (
        <MemoryGroup label={t("settings.memory.plan")}>
          <MemoryItem
            key="plan"
            value={plan.goal}
            title={t("settings.memory.planUntil", { until: plan.until })}
            meta={`${t("settings.memory.planMeta", { planned: plan.planned, done: plan.done })}${plan.behind.length ? t("settings.memory.planBehind", { count: plan.behind.length }) : ""}`}
            onForget={() => forget("plan", "plan=1", t("settings.memory.planDeleted"))}
            forgetLabel={t("settings.memory.deletePlan")}
          />
        </MemoryGroup>
      )}
      {followups.length > 0 && (
        <MemoryGroup label={t("settings.memory.followups")}>
          {followups.map((f) => (
            <MemoryItem
              key={f.id}
              value={f.why}
              title={f.at ? format.dateTime(new Date(f.at), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : t("settings.memory.promised")}
            />
          ))}
        </MemoryGroup>
      )}
      {episodes.length > 0 && (
        <MemoryGroup label={t("settings.memory.episodes")}>
          {episodes.slice(0, 12).map((e) => (
            <MemoryItem
              key={e.id}
              value={e.summary}
              title={`${e.day}${e.mood ? ` · ${e.mood}` : ""}`}
              onForget={() => forget(`episode:${e.id}`, `episode=${e.id}`, t("settings.memory.episodeDeleted", { day: e.day }))}
              forgetLabel={t("settings.memory.deleteEpisode", { day: e.day })}
            />
          ))}
        </MemoryGroup>
      )}
    </SettingsGroup>
  );
}

/* ---------------- your own skills ---------------- */

interface SkillList {
  skills: { name: string; description: string; enabled: boolean; files: string[]; hint?: string; manual?: boolean; auto?: boolean }[];
  limit: number;
}

const BUILT_IN = ["plan", "split", "quiz", "explain", "review"] as const;
const SKILLS_CACHE = "account.companion-skills.v1";

/**
 * The companion's skills: Nook's own, and the ones you give it (a SKILL.md, or a zip of the skill's folder, as in
 * Claude Code). Yours run with /<name>, or when the companion sees they fit.
 */
export function CompanionSkills() {
  const t = useTranslations("companion");
  const { value: list } = useCached<SkillList>(SKILLS_CACHE, () => fetch("/api/agent/skills").then((r) => (r.ok ? (r.json() as Promise<SkillList>) : undefined)));
  const [busy, setBusy] = useState(false);
  const reload = async () => {
    const r = await fetch("/api/agent/skills");
    if (r.ok) writeCache(SKILLS_CACHE, (await r.json()) as SkillList);
  };
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const r = await fetch("/api/agent/skills", { method: "POST", body });
      const j = (await r.json().catch(() => ({}))) as { skills?: { name: string }[]; error?: string; message?: string };
      if (r.ok && j.skills) toast.success(t("settings.skills.added", { names: j.skills.map((s) => `/${s.name}`).join("  ") }));
      else toast.error(t("settings.skills.failed"), j.error ? t(`settings.skills.error.${j.error}` as never) : undefined);
      await reload();
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (name: string, enabled: boolean) => {
    if (list) writeCache(SKILLS_CACHE, { ...list, skills: list.skills.map((s) => (s.name === name ? { ...s, enabled } : s)) });
    await fetch("/api/agent/skills", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, enabled }) });
    await reload();
  };
  const remove = async (name: string) => {
    await fetch(`/api/agent/skills?name=${encodeURIComponent(name)}`, { method: "DELETE" });
    toast.success(t("settings.skills.removed", { name }));
    await reload();
  };
  const template = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([t("settings.skills.template")], { type: "text/markdown" }));
    a.download = "SKILL.md";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const pick = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".md,.zip,.skill,text/markdown,application/zip";
    input.onchange = () => input.files?.[0] && void upload(input.files[0]);
    input.click();
  };
  const mine = list?.skills ?? [];
  return (
    <SettingsGroup
      title={t("settings.skills.title")}
      footer={t("settings.skills.footer")}
      action={
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={template}>
            <FileDown className="size-3.5" aria-hidden />
            {t("settings.skills.template_button")}
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={pick} disabled={busy || (!!list && mine.length >= list.limit)}>
            <Upload className="size-3.5" aria-hidden />
            {t("settings.skills.add")}
          </Button>
        </div>
      }
    >
      {mine.length === 0 && <PageEmptyState compact icon={Sparkles} title={t("settings.skills.emptyTitle")} description={t("settings.skills.emptyDesc")} />}
      {mine.map((s) => (
        <SettingRow
          key={s.name}
          stack
          title={
            <span className="font-mono text-sm">
              /{s.name}
              {s.hint && <span className="text-muted-foreground"> {s.hint}</span>}
            </span>
          }
          description={
            <>
              {s.description}
              {(s.auto === false || s.manual === false) && (
                <span className="block text-xs text-muted-foreground">{t(s.auto !== false ? "settings.skills.autoOnly" : "settings.skills.manualOnly")}</span>
              )}
              {s.files.length > 1 && <span className="block text-xs text-muted-foreground">{t("settings.skills.files", { count: s.files.length })}</span>}
            </>
          }
          control={
            <div className="flex items-center gap-1">
              <Switch checked={s.enabled} onCheckedChange={(v) => void toggle(s.name, v)} aria-label={t("settings.skills.toggle", { name: s.name })} />
              <IconButton label={t("settings.skills.remove", { name: s.name })} icon={<Trash2 className="size-4" />} className="p-1.5" onClick={() => void remove(s.name)} />
            </div>
          }
        />
      ))}
      <SettingRow
        stack={false}
        title={t("settings.skills.builtIn")}
        description={BUILT_IN.map((id) => t(`sheet.commands.${id}.label`)).join("  ")}
        control={<Badge variant="secondary">{t("settings.skills.always")}</Badge>}
      />
    </SettingsGroup>
  );
}
