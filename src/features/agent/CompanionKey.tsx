"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { KeyRound, Loader2 } from "lucide-react";
import { Badge, Button, Input, Switch, toast } from "@yuhuanowo/yunui";
import { SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { useCached } from "@/lib/cache";
import { KEY_CACHE, loadKey, removeKey, saveKey, setUseOwn, testKey, type KeyState } from "./byok";
import type { StepT } from "./steps";

/**
 * 設定 → 帳號 → 讀書夥伴 → 用自己的金鑰: an Anthropic-compatible key and gateway URL. The key is
 * tested against the gateway's /v1/models, sealed on the server, and only ever shown as ••••last4.
 */
export function CompanionKey() {
  const t = useTranslations("companion");
  const ts = t as unknown as StepT;
  const { value: k } = useCached<KeyState>(KEY_CACHE, loadKey);
  const [editing, setEditing] = useState(false);
  const [base, setBase] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  if (!k) return null;
  const open = editing || !k.has;
  const start = () => {
    setBase(k.base ?? "https://api.anthropic.com");
    setKey("");
    setResult(null);
    setEditing(true);
  };

  const url = () => base.trim() || "https://api.anthropic.com";
  const test = async () => {
    setBusy("test");
    const r = await testKey(url(), key);
    setBusy(null);
    setResult(
      r.ok
        ? r.sample?.length
          ? { ok: true, text: t("key.connectedSample", { count: r.count ?? 0, sample: r.sample.slice(0, 3).join(ts("step.listSep")) }) }
          : { ok: true, text: t("key.connected", { count: r.count ?? 0 }) }
        : { ok: false, text: r.error ?? t("key.failed") },
    );
  };
  const save = async () => {
    setBusy("save");
    const r = await saveKey(url(), key);
    setBusy(null);
    if (!r.ok) return setResult({ ok: false, text: r.error ?? t("key.saveFailed") });
    toast.success(t("key.saved", { count: r.models ?? 0 }));
    setEditing(false);
    setKey("");
  };

  return (
    <SettingsGroup title={t("key.title")} footer={t("key.footer")}>
      {k.has && !editing && (
        <div className="flex items-center gap-3 py-3">
          <IconTile size={32}>
            <KeyRound />
          </IconTile>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="font-mono">{k.masked}</span>
              {k.status === "failed" ? (
                <Badge variant="outline" className="text-[11px] text-warning">
                  {t("key.failed")}
                </Badge>
              ) : k.useOwn ? (
                <Badge variant="outline" className="text-[11px]">
                  {t("key.inUse")}
                </Badge>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">{k.base}</p>
            {k.status === "failed" && k.error && <p className="mt-0.5 text-xs text-warning">{k.error}</p>}
          </div>
          <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
            {t("key.use")}
            <Switch label={t("key.useLabel")} checked={k.useOwn} onCheckedChange={(v) => void setUseOwn(v)} />
          </span>
        </div>
      )}
      {k.has && !editing && (
        <div className="flex gap-2 pb-3">
          <Button size="sm" variant="secondary" onClick={start}>
            {t("key.change")}
          </Button>
          <Button size="sm" variant="ghost" className="text-error" onClick={() => void removeKey()}>
            {t("key.remove")}
          </Button>
        </div>
      )}
      {open && (
        <form
          className="flex flex-col gap-2 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="text-xs text-muted-foreground" htmlFor="byok-base">
            {t("key.gateway")}
          </label>
          <Input id="byok-base" value={base} onChange={(e) => setBase(e.target.value)} placeholder={t("key.gatewayPlaceholder")} inputMode="url" autoComplete="off" />
          <label className="text-xs text-muted-foreground" htmlFor="byok-key">
            {k.has ? t("key.keyLabelHas", { masked: k.masked ?? "" }) : t("key.keyLabel")}
          </label>
          <Input id="byok-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…" autoComplete="off" />
          {result && <p className={result.ok ? "text-xs text-success" : "text-xs text-warning"}>{result.text}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" size="sm" variant="secondary" disabled={!!busy || (!key && !k.has)} onClick={() => void test()}>
              {busy === "test" && <Loader2 className="size-3.5 animate-spin" />}
              {t("key.test")}
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={!!busy || (!key && !k.has)}>
              {busy === "save" && <Loader2 className="size-3.5 animate-spin" />}
              {t("key.save")}
            </Button>
            {k.has && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                {t("key.cancel")}
              </Button>
            )}
          </div>
        </form>
      )}
    </SettingsGroup>
  );
}
