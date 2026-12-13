"use client";

import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Badge, Button, Input, Switch, toast } from "@yuhuanowo/yunui";
import { SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { IconTile } from "@yuhuanowo/yunui/patterns";
import { useCached } from "@/lib/cache";
import { KEY_CACHE, loadKey, removeKey, saveKey, setUseOwn, testKey, type KeyState } from "./byok";

/**
 * 設定 → 帳號 → 讀書夥伴 → 用自己的金鑰: an Anthropic-compatible key and gateway URL. The key is
 * tested against the gateway's /v1/models, sealed on the server, and only ever shown as ••••last4.
 */
export function CompanionKey() {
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
    setResult(r.ok ? { ok: true, text: `連上了，有 ${r.count} 個聊天模型${r.sample?.length ? `（${r.sample.slice(0, 3).join("、")}…）` : ""}` } : { ok: false, text: r.error ?? "連不上" });
  };
  const save = async () => {
    setBusy("save");
    const r = await saveKey(url(), key);
    setBusy(null);
    if (!r.ok) return setResult({ ok: false, text: r.error ?? "沒存成功" });
    toast.success(`已改用你的金鑰（${r.models} 個模型）`);
    setEditing(false);
    setKey("");
  };

  return (
    <SettingsGroup title="用自己的金鑰" footer="金鑰加密存在伺服器上，不會再傳回瀏覽器。用你的金鑰時不算 Nook 的免費額度，費用由你的帳號付；整理記憶、辨識講義、搜尋也一起用你的金鑰。">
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
                  連不上
                </Badge>
              ) : k.useOwn ? (
                <Badge variant="outline" className="text-[11px]">
                  使用中
                </Badge>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">{k.base}</p>
            {k.status === "failed" && k.error && <p className="mt-0.5 text-xs text-warning">{k.error}</p>}
          </div>
          <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
            使用
            <Switch label="使用自己的金鑰" checked={k.useOwn} onCheckedChange={(v) => void setUseOwn(v)} />
          </span>
        </div>
      )}
      {k.has && !editing && (
        <div className="flex gap-2 pb-3">
          <Button size="sm" variant="secondary" onClick={start}>
            換金鑰
          </Button>
          <Button size="sm" variant="ghost" className="text-error" onClick={() => void removeKey()}>
            移除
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
            閘道網址（相容 Anthropic Messages API）
          </label>
          <Input id="byok-base" value={base} onChange={(e) => setBase(e.target.value)} placeholder="https://api.anthropic.com（留空用這個）" inputMode="url" autoComplete="off" />
          <label className="text-xs text-muted-foreground" htmlFor="byok-key">
            API 金鑰{k.has ? `（留空＝沿用 ${k.masked}）` : ""}
          </label>
          <Input id="byok-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…" autoComplete="off" />
          {result && <p className={result.ok ? "text-xs text-success" : "text-xs text-warning"}>{result.text}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" size="sm" variant="secondary" disabled={!!busy || (!key && !k.has)} onClick={() => void test()}>
              {busy === "test" && <Loader2 className="size-3.5 animate-spin" />}
              測試連線
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={!!busy || (!key && !k.has)}>
              {busy === "save" && <Loader2 className="size-3.5 animate-spin" />}
              儲存並使用
            </Button>
            {k.has && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                取消
              </Button>
            )}
          </div>
        </form>
      )}
    </SettingsGroup>
  );
}
