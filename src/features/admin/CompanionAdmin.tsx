"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { tr } from "@/i18n/translator";
import { Cpu, KeyRound, RefreshCw, Search, Sparkles, Users } from "lucide-react";
import { Badge, Button, Input, NumberInput, Switch, toast } from "@yuhuanowo/yunui";
import { ModelManagerCard } from "@yuhuanowo/yunui/ai";
import { CapabilityIcon, ModelAvatar, getModelDeveloperId, getProviderName } from "@yuhuanowo/yunui/model";
import { ModelSelect, type ModelSelectOption } from "@yuhuanowo/yunui/pickers";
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

type T = ReturnType<typeof useTranslations<"admin">>;
const providerName = (p: string, t: T) => (p === "other" ? t("common.other") : getProviderName(p) || p);

async function patchSite(patch: Partial<Site>): Promise<Site | null> {
  const r = await fetch("/api/admin/companion/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
  if (!r.ok) {
    toast.error(tr("admin")("companion.saveFailed"));
    return null;
  }
  return (await r.json()).site;
}

export function CompanionAdmin() {
  const t = useTranslations("admin");
  const [site, setSite] = useState<Site | null>(null);
  const [gateway, setGateway] = useState<GatewayModel[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch("/api/admin/companion/settings")
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 403 ? tr("admin")("companion.onlyAdmins") : `HTTP ${r.status}`);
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

  // the list is kept for an hour: a model just added at the gateway shows up when asked again
  const reload = async () => {
    setReloading(true);
    try {
      const r = await fetch("/api/admin/companion/settings?fresh=1");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      setGateway(j.gateway);
      toast.success(t("companion.models.reloaded", { count: j.gateway.length }));
    } catch (e) {
      toast.error(t("companion.models.reloadFailed", { reason: e instanceof Error ? e.message : String(e) }));
    } finally {
      setReloading(false);
    }
  };

  const save = async (patch: Partial<Site>) => {
    const next = await patchSite(patch);
    if (next) setSite(next);
  };

  const groups = useMemo(() => {
    const m = new Map<string, GatewayModel[]>();
    for (const g of gateway) m.set(g.provider, [...(m.get(g.provider) ?? []), g]);
    return [...m.entries()].sort((a, b) => providerName(a[0], t).localeCompare(providerName(b[0], t)));
  }, [gateway, t]);

  if (error) return <PageErrorState compact message={error} retryLabel={t("common.reload")} onRetry={() => location.reload()} />;
  if (!site) return <PageLoadingState compact message={t("companion.loading")} />;

  const open = (id: string) => site.models === null || site.models.includes(id) || id === site.defaultModel;
  const toggle = (id: string, on: boolean) => {
    const cur = site.models ?? gateway.map((g) => g.id);
    void save({ models: on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id) });
  };
  const openCount = gateway.filter((g) => open(g.id)).length;

  return (
    <div className="flex flex-col gap-6">
      <SettingsGroup title={t("companion.defaults.title")}>
        <SettingRow
          stack={false}
          title={t("companion.defaults.model.title")}
          description={t("companion.defaults.model.desc")}
          control={<ModelPick value={site.defaultModel} models={gateway} onChange={(v) => void save({ defaultModel: v })} label={t("companion.defaults.model.aria")} />}
        />
        <SettingRow
          stack={false}
          title={t("companion.defaults.fast.title")}
          description={t("companion.defaults.fast.desc")}
          control={<ModelPick value={site.fastModel ?? ""} models={gateway} auto onChange={(v) => void save({ fastModel: v || null })} label={t("companion.defaults.fast.aria")} />}
        />
        <SettingRow
          stack={false}
          title={t("companion.defaults.turns.title")}
          description={t("companion.defaults.turns.desc")}
          control={
            <NumberInput
              value={site.dailyTurns}
              min={0}
              max={10000}
              onChange={(v) => setSite({ ...site, dailyTurns: v })}
              onBlur={() => void save({ dailyTurns: site.dailyTurns })}
              aria-label={t("companion.defaults.turns.aria")}
              className="w-32"
            />
          }
        />
        <SettingRow
          stack={false}
          title={t("companion.defaults.usd.title")}
          description={t("companion.defaults.usd.desc")}
          control={
            <NumberInput
              value={site.dailyUsd}
              min={0}
              max={1000}
              step={0.1}
              onChange={(v) => setSite({ ...site, dailyUsd: Math.round(v * 100) / 100 })}
              onBlur={() => void save({ dailyUsd: site.dailyUsd })}
              aria-label={t("companion.defaults.usd.aria")}
              className="w-32"
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup
        title={t("companion.models.group", { open: openCount, total: gateway.length })}
        action={
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Button variant="ghost" size="sm" onClick={() => void reload()} disabled={reloading} aria-label={t("companion.models.reload")} title={t("companion.models.reload")}>
              <RefreshCw className={reloading ? "size-3.5 animate-spin" : "size-3.5"} aria-hidden />
            </Button>
            {t("companion.models.allOpen")}
            <Switch label={t("companion.models.allOpen")} checked={site.models === null} onCheckedChange={(v) => void save({ models: v ? null : gateway.map((g) => g.id) })} />
          </span>
        }
        footer={t("companion.models.footer")}
      >
        {!gateway.length && <PageEmptyState compact icon={Cpu} title={t("companion.models.none")} />}
        {groups.map(([provider, list]) => (
          <div key={provider} className="py-2">
            <p className="px-0.5 pb-1 text-[11px] font-medium text-muted-foreground">{providerName(provider, t)}</p>
            <ul className="flex flex-col" aria-label={t("companion.models.providerAria", { provider: providerName(provider, t) })}>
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
                          {t("companion.models.default")}
                        </Badge>
                      ) : undefined
                    }
                    selectSlot={
                      <Switch
                        label={t("companion.models.openAria", { label: m.label, id: m.id })}
                        checked={open(m.id)}
                        disabled={m.id === site.defaultModel}
                        onCheckedChange={(v) => toggle(m.id, v)}
                      />
                    }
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

/** YunUI's model picker (search, makers, what each can do) over the gateway's list; "Auto" and a model that has left the list stay choosable. */
function ModelPick({ value, models, onChange, auto, label }: { value: string; models: GatewayModel[]; onChange: (v: string) => void; auto?: boolean; label: string }) {
  const t = useTranslations("admin");
  const options = useMemo<ModelSelectOption[]>(() => {
    const out = toModelOptions(models, { labels: { default: t("companion.modelPick.default"), other: t("common.other") }, size: 20 });
    if (value && !models.some((m) => m.id === value)) out.unshift({ id: value, label: value, group: "other", groupLabel: t("common.other") });
    if (auto)
      out.unshift({
        id: "__auto",
        label: t("companion.modelPick.auto"),
        group: "auto",
        groupLabel: t("companion.modelPick.auto"),
        icon: (
          <IconTile size={20}>
            <Sparkles />
          </IconTile>
        ),
      });
    return out;
  }, [models, value, auto, t]);
  return (
    <div aria-label={label} role="group">
      <ModelSelect
        className="w-56 max-w-[60vw]"
        options={options}
        value={value || "__auto"}
        onChange={(v) => onChange(v === "__auto" ? "" : v)}
        labels={{
          placeholder: t("companion.modelPick.placeholder"),
          search: t("companion.modelPick.search"),
          clearSearch: t("companion.modelPick.clearSearch"),
          clearFilters: t("companion.modelPick.clearFilters"),
          all: t("companion.modelPick.all"),
          noResults: t("companion.modelPick.noResults"),
        }}
      />
    </div>
  );
}

/** Per-person overrides: limits (empty = the default) and a pause. */
function People({ defaults }: { defaults: { turns: number; usd: number } }) {
  const t = useTranslations("admin");
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<Person[] | null>(null);
  const load = useCallback(async (query: string) => {
    const r = await fetch(`/api/admin/companion/users?q=${encodeURIComponent(query)}`);
    if (r.ok) setPeople((await r.json()).users);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(q), 250);
    return () => clearTimeout(timer);
  }, [q, load]);
  const patch = async (id: string, body: Partial<Pick<Person, "limitTurns" | "limitUsd" | "blocked">>) => {
    setPeople((ps) => ps?.map((p) => (p.id === id ? { ...p, ...body } : p)) ?? null);
    const r = await fetch(`/api/admin/companion/users/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (r?.ok) return;
    toast.error(t("companion.saveFailed"));
    void load(q); // what the server has, not what was asked for
  };
  return (
    <SettingsGroup title={t("companion.people.title")} footer={t("companion.people.footer")}>
      <div className="relative py-3">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("companion.people.search")} aria-label={t("companion.people.searchAria")} className="h-9 pl-8" />
      </div>
      {!people && <PageLoadingState compact message={t("companion.loading")} />}
      {people && !people.length && <PageEmptyState compact icon={Users} title={t("companion.people.empty")} />}
      <ul className="flex flex-col divide-y divide-border" aria-label={t("nav.users")}>
        {(people ?? []).map((p) => {
          const name = p.name || t("companion.people.noName");
          return (
            <li key={p.id}>
              <QuotaRow
                name={name}
                badges={
                  p.ownKey ? (
                    <Badge variant="outline" className="gap-1 text-[11px]">
                      <KeyRound className="size-3" />
                      {p.useOwn ? t("companion.people.ownKeyUsed") : t("companion.people.ownKey")}
                    </Badge>
                  ) : undefined
                }
                subtitle={t("companion.people.subtitle", { email: p.email, turns: p.turnsToday, usd: `$${p.usdToday.toFixed(2)}` })}
                limits={[
                  {
                    id: "turns",
                    ariaLabel: t("companion.people.turnsAria", { name: p.name || p.email }),
                    value: p.limitTurns,
                    placeholder: String(defaults.turns),
                    onCommit: (v) => void patch(p.id, { limitTurns: v }),
                  },
                  {
                    id: "usd",
                    ariaLabel: t("companion.people.usdAria", { name: p.name || p.email }),
                    value: p.limitUsd,
                    placeholder: `$${defaults.usd}`,
                    step: 0.1,
                    onCommit: (v) => void patch(p.id, { limitUsd: v }),
                  },
                ]}
                blocked={p.blocked}
                onBlockedChange={(v) => void patch(p.id, { blocked: v })}
                blockLabel={t("companion.people.pause", { name })}
                blockText={t("companion.people.pauseText")}
              />
            </li>
          );
        })}
      </ul>
    </SettingsGroup>
  );
}
