"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Cpu, KeyRound, Search, Sparkles, Users } from "lucide-react";
import { Badge, Input, NumberInput, Switch, toast } from "@yuhuanowo/yunui";
import { CapabilityIcon, ModelAvatar, ModelManagerCard, ModelSelect, getModelDeveloperId, getProviderName, type ModelSelectOption } from "@yuhuanowo/yunui/ai";
import { IconTile, PageEmptyState, PageErrorState, PageLoadingState, QuotaRow, SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { toModelOptions } from "@/features/agent/model-options";

/*
 * The companion's admin settings, for /admin (mounted by the admin console; no props, it fetches
 * its own data from /api/admin/companion/*): which gateway models are open to everyone, the
 * default and fast models, the default daily limits, and per-person overrides.
 */

interface Site {
  models: string[] | null;
  defaultModel: string;
  fastModel: string | null;
  dailyTurns: number;
  dailyUsd: number;
}
interface GatewayModel {
  id: string;
  label: string;
  provider: string;
  images: boolean;
  thinking: boolean;
}
interface Person {
  id: string;
  name: string;
  email: string;
  limitTurns: number | null;
  limitUsd: number | null;
  blocked: boolean;
  ownKey: boolean;
  useOwn: boolean;
  turnsToday: number;
  usdToday: number;
}

const providerName = (p: string) => (p === "other" ? "其他" : getProviderName(p) || p);

async function patchSite(patch: Partial<Site>): Promise<Site | null> {
  const r = await fetch("/api/admin/companion/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
  if (!r.ok) {
    toast.error("沒有存成功");
    return null;
  }
  return (await r.json()).site;
}

export function CompanionAdmin() {
  const [site, setSite] = useState<Site | null>(null);
  const [gateway, setGateway] = useState<GatewayModel[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetch("/api/admin/companion/settings")
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 403 ? "只有管理員能看" : `HTTP ${r.status}`);
        return r.json();
      })
      .then((j) => {
        if (!alive) return;
        setSite(j.site);
        setGateway(j.gateway);
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  const save = async (patch: Partial<Site>) => {
    const next = await patchSite(patch);
    if (next) setSite(next);
  };

  const groups = useMemo(() => {
    const m = new Map<string, GatewayModel[]>();
    for (const g of gateway) m.set(g.provider, [...(m.get(g.provider) ?? []), g]);
    return [...m.entries()].sort((a, b) => providerName(a[0]).localeCompare(providerName(b[0])));
  }, [gateway]);

  if (error) return <PageErrorState compact message={error} retryLabel="重新載入" onRetry={() => location.reload()} />;
  if (!site) return <PageLoadingState compact message="載入中…" />;

  const open = (id: string) => site.models === null || site.models.includes(id) || id === site.defaultModel;
  const toggle = (id: string, on: boolean) => {
    const cur = site.models ?? gateway.map((g) => g.id);
    void save({ models: on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id) });
  };
  const openCount = gateway.filter((g) => open(g.id)).length;

  return (
    <div className="flex flex-col gap-6">
      <SettingsGroup title="預設">
        <SettingRow
          title="預設模型"
          description="每個人一開始用的模型（永遠開放）。"
          control={<ModelPick value={site.defaultModel} models={gateway} onChange={(v) => void save({ defaultModel: v })} label="預設模型" />}
        />
        <SettingRow
          title="快速模型"
          description="標題、主動提醒、整理記憶、改簡答題。自動＝從清單挑便宜快速的。"
          control={<ModelPick value={site.fastModel ?? ""} models={gateway} auto onChange={(v) => void save({ fastModel: v || null })} label="快速模型" />}
        />
        <SettingRow
          title="每人每天的次數"
          description="用 Nook 的金鑰時；用自己金鑰的人不受限。"
          control={
            <NumberInput
              value={site.dailyTurns}
              min={0}
              max={10000}
              onChange={(v) => setSite({ ...site, dailyTurns: v })}
              onBlur={() => void save({ dailyTurns: site.dailyTurns })}
              aria-label="每人每天的次數"
              className="w-32"
            />
          }
        />
        <SettingRow
          title="每人每天的花費上限（USD）"
          description="依模型服務回報的費用估計；0 ＝不限。"
          control={
            <NumberInput
              value={site.dailyUsd}
              min={0}
              max={1000}
              step={0.1}
              onChange={(v) => setSite({ ...site, dailyUsd: Math.round(v * 100) / 100 })}
              onBlur={() => void save({ dailyUsd: site.dailyUsd })}
              aria-label="每人每天的花費上限"
              className="w-32"
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup
        title={`開放給大家的模型 · ${openCount}/${gateway.length}`}
        action={
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            全部開放
            <Switch label="全部開放" checked={site.models === null} onCheckedChange={(v) => void save({ models: v ? null : gateway.map((g) => g.id) })} />
          </span>
        }
        footer="從閘道的 /v1/models 自動列出（略過 embedding、生圖、語音模型）。新上架的模型在「全部開放」時自動開放。"
      >
        {!gateway.length && <PageEmptyState compact icon={Cpu} title="閘道沒有回模型清單。" />}
        {groups.map(([provider, list]) => (
          <div key={provider} className="py-2">
            <p className="px-0.5 pb-1 text-[11px] font-medium text-muted-foreground">{providerName(provider)}</p>
            <ul className="flex flex-col" aria-label={`${providerName(provider)} 的模型`}>
              {list.map((m) => (
                <li key={m.id}>
                  <ModelManagerCard
                    variant="row"
                    icon={<ModelAvatar developer={getModelDeveloperId(m.id, m.label)} provider={getModelDeveloperId(m.id, m.label)} size={24} />}
                    name={m.label}
                    ids={<span className="truncate">{m.id}</span>}
                    capabilities={
                      m.thinking || m.images
                        ? {
                            value: (
                              <>
                                {m.thinking && <CapabilityIcon capability="thinking" />}
                                {m.images && <CapabilityIcon capability="vision" />}
                              </>
                            ),
                          }
                        : undefined
                    }
                    nameBadges={
                      m.id === site.defaultModel ? (
                        <Badge variant="outline" className="text-[11px]">
                          預設
                        </Badge>
                      ) : undefined
                    }
                    selectSlot={<Switch label={`開放 ${m.label}（${m.id}）`} checked={open(m.id)} disabled={m.id === site.defaultModel} onCheckedChange={(v) => toggle(m.id, v)} />}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </SettingsGroup>

      <People defaults={{ turns: site.dailyTurns, usd: site.dailyUsd }} />
    </div>
  );
}

/** YunUI's model picker (search, makers, what each can do) over the gateway's list; "自動" and a model that has left the list stay choosable. */
function ModelPick({ value, models, onChange, auto, label }: { value: string; models: GatewayModel[]; onChange: (v: string) => void; auto?: boolean; label: string }) {
  const options = useMemo<ModelSelectOption[]>(() => {
    const out = toModelOptions(models, { labels: { default: "預設", other: "其他" }, size: 20 });
    if (value && !models.some((m) => m.id === value)) out.unshift({ id: value, label: value, group: "other", groupLabel: "其他" });
    if (auto)
      out.unshift({
        id: "__auto",
        label: "自動",
        group: "auto",
        groupLabel: "自動",
        icon: (
          <IconTile size={20}>
            <Sparkles />
          </IconTile>
        ),
      });
    return out;
  }, [models, value, auto]);
  return (
    <div aria-label={label} role="group">
      <ModelSelect
        className="w-56 max-w-[60vw]"
        options={options}
        value={value || "__auto"}
        onChange={(v) => onChange(v === "__auto" ? "" : v)}
        labels={{ placeholder: "選一個模型", search: "找模型…", clearSearch: "清除", clearFilters: "清除篩選", all: "全部", noResults: "沒有符合的模型" }}
      />
    </div>
  );
}

/** Per-person overrides: limits (empty = the default) and a pause. */
function People({ defaults }: { defaults: { turns: number; usd: number } }) {
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<Person[] | null>(null);
  const load = useCallback(async (query: string) => {
    const r = await fetch(`/api/admin/companion/users?q=${encodeURIComponent(query)}`);
    if (r.ok) setPeople((await r.json()).users);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(q), 250);
    return () => clearTimeout(t);
  }, [q, load]);
  const patch = async (id: string, body: Partial<Pick<Person, "limitTurns" | "limitUsd" | "blocked">>) => {
    setPeople((ps) => ps?.map((p) => (p.id === id ? { ...p, ...body } : p)) ?? null);
    const r = await fetch(`/api/admin/companion/users/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) toast.error("沒有存成功");
  };
  return (
    <SettingsGroup title="個別設定" footer="空白＝用上面的預設。暫停後他還是能改用自己的金鑰。">
      <div className="relative py-3">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="找名字或 email" aria-label="找人" className="h-9 pl-8" />
      </div>
      {!people && <PageLoadingState compact message="載入中…" />}
      {people && !people.length && <PageEmptyState compact icon={Users} title="沒有符合的人。" />}
      <ul className="flex flex-col divide-y divide-border" aria-label="使用者">
        {(people ?? []).map((p) => (
          <li key={p.id}>
            <QuotaRow
              name={p.name || "（沒有名字）"}
              badges={
                p.ownKey ? (
                  <Badge variant="outline" className="gap-1 text-[11px]">
                    <KeyRound className="size-3" />
                    {p.useOwn ? "用自己的金鑰" : "有自己的金鑰"}
                  </Badge>
                ) : undefined
              }
              subtitle={`${p.email} · 今天 ${p.turnsToday} 次 · $${p.usdToday.toFixed(2)}`}
              limits={[
                { id: "turns", ariaLabel: `${p.name || p.email} 每天次數`, value: p.limitTurns, placeholder: String(defaults.turns), onCommit: (v) => void patch(p.id, { limitTurns: v }) },
                { id: "usd", ariaLabel: `${p.name || p.email} 每天花費上限`, value: p.limitUsd, placeholder: `$${defaults.usd}`, step: 0.1, onCommit: (v) => void patch(p.id, { limitUsd: v }) },
              ]}
              blocked={p.blocked}
              onBlockedChange={(v) => void patch(p.id, { blocked: v })}
              blockLabel={`暫停 ${p.name || p.email}`}
              blockText="暫停"
            />
          </li>
        ))}
      </ul>
    </SettingsGroup>
  );
}

export const AdminTile = () => (
  <IconTile size={32}>
    <KeyRound />
  </IconTile>
);
