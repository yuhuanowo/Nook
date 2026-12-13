"use client";

import { useState } from "react";
import { Badge, Button, Checkbox, InlineCode, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SegmentedSelect, Switch, Textarea } from "@yuhuanowo/yunui";
import { IconTile, OAUTH_ICONS, SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { KeyRound } from "lucide-react";
import { SPRITE_SCENES } from "@/engines/scene/sprite/scenes";
import { GRADIENT_PREFIX, GRADIENTS } from "@/engines/scene/gradient/presets";
import { WIDGETS } from "@/features/widgets/widgets";
import { act, useAdmin } from "./api";
import { Section } from "./parts";

type Tone = "info" | "warning" | "success";
interface SiteSettings {
  registrationOpen: boolean;
  emailLogin: boolean;
  announcement: { text: string; tone: Tone } | null;
  maintenance: string | null;
  defaultSceneId: string | null;
  defaultHomeWidgets: string[] | null;
}
interface Payload {
  settings: SiteSettings;
  defaults: SiteSettings;
  oauth: { configured: { id: string; name: string }[]; missing: { id: string; name: string }[]; callbackBase: string | null };
}

const SCENES = [...SPRITE_SCENES.map((s) => ({ id: s.id, name: s.name })), ...GRADIENTS.map((g) => ({ id: `${GRADIENT_PREFIX}${g.id}`, name: g.name }))];

export function SettingsSection() {
  const { data, error, loading, reload } = useAdmin<Payload>("/api/admin/settings");
  const s = data?.settings;
  const save = async (patch: Partial<SiteSettings>, ok: string) => (await act("/api/admin/settings", patch, ok, "PATCH")) && reload();
  const widgets = s?.defaultHomeWidgets ?? [];
  return (
    <Section title="網站設定" description="存在資料庫裡，改了立刻生效；環境變數只是預設值。" onReload={reload} loading={loading} error={error} ready={!!s}>
      {s && data && (
        <div className="flex max-w-3xl flex-col gap-6">
          <SettingsGroup title="帳號">
            <SettingRow
              title="開放註冊"
              description="關掉後新的人不能建立帳號（Email 或第一次用 Google 等登入都一樣）；已經有帳號的照常登入。"
              control={<Switch label="開放註冊" checked={s.registrationOpen} onCheckedChange={(v) => void save({ registrationOpen: v }, v ? "已開放註冊" : "已關閉註冊")} />}
            />
            <SettingRow
              title="Email 登入"
              description="用 Email 和密碼登入、註冊。關掉後只剩 Google、GitHub 等。"
              control={<Switch label="Email 登入" checked={s.emailLogin} onCheckedChange={(v) => void save({ emailLogin: v }, v ? "已開啟 Email 登入" : "已關閉 Email 登入")} />}
            />
          </SettingsGroup>
          <SettingsGroup
            title="第三方登入"
            footer={
              data.oauth.callbackBase ? (
                <>
                  每個供應商的回呼網址是 <InlineCode>{`${data.oauth.callbackBase}/<供應商>`}</InlineCode>，設定在部署的環境變數裡（見 docs/DEPLOY）。
                </>
              ) : undefined
            }
          >
            {[...data.oauth.configured.map((p) => ({ ...p, on: true })), ...data.oauth.missing.map((p) => ({ ...p, on: false }))].map((p) => (
              <SettingRow
                key={p.id}
                title={
                  <span className="flex items-center gap-2.5">
                    <IconTile size={28}>{(OAUTH_ICONS as Record<string, React.ReactNode>)[p.id] ?? <KeyRound />}</IconTile>
                    {p.name}
                  </span>
                }
                description={data.oauth.callbackBase ? <span className="font-mono text-xs">{`${data.oauth.callbackBase}/${p.id}`}</span> : undefined}
                control={p.on ? <Badge variant="secondary">已設定</Badge> : <Badge variant="outline">沒設定</Badge>}
              />
            ))}
            {data.oauth.configured.length + data.oauth.missing.length === 0 && <p className="py-3 text-sm text-muted-foreground">沒有第三方登入</p>}
          </SettingsGroup>
          <AnnouncementEditor key={`a:${s.announcement?.text ?? ""}:${s.announcement?.tone ?? ""}`} current={s.announcement} save={save} />
          <MaintenanceEditor key={`m:${s.maintenance ?? ""}`} current={s.maintenance} save={save} />
          <SettingsGroup title="新來的人" footer="只影響第一次打開 Nook 的人；已經在用的人不會被改。">
            <SettingRow
              title="預設場景"
              control={
                <Select value={s.defaultSceneId ?? "__none"} onValueChange={(v) => void save({ defaultSceneId: v === "__none" ? null : v }, "已更新預設場景")}>
                  <SelectTrigger className="w-52" aria-label="預設場景">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">不指定（雨天窗邊）</SelectItem>
                    {SCENES.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            />
            <div className="py-3">
              <p className="text-sm font-medium">主畫面的小工具</p>
              <p className="mt-0.5 text-xs text-muted-foreground">沒選就用 Nook 的預設。</p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {WIDGETS.map((w) => (
                  <label key={w.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={widgets.includes(w.id)}
                      onCheckedChange={(on) => {
                        const next = on ? [...widgets, w.id] : widgets.filter((x) => x !== w.id);
                        void save({ defaultHomeWidgets: next.length ? next.slice(0, 12) : null }, "已更新預設小工具");
                      }}
                      aria-label={w.name}
                    />
                    {w.name}
                  </label>
                ))}
              </div>
            </div>
          </SettingsGroup>
        </div>
      )}
    </Section>
  );
}

type Save = (patch: Partial<SiteSettings>, ok: string) => Promise<unknown>;

/** Edits start from what's saved; a save reloads the settings, which remounts these (by key). */
function AnnouncementEditor({ current, save }: { current: SiteSettings["announcement"]; save: Save }) {
  const [text, setText] = useState(current?.text ?? "");
  const [tone, setTone] = useState<Tone>(current?.tone ?? "info");
  return (
    <SettingsGroup title="公告" footer="顯示在每個人房間的上方，看過的人可以關掉；內容換了會再出現一次。">
      <div className="flex flex-col gap-3 py-3">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={200} rows={2} placeholder="例如：期末考週，自習室開到凌晨兩點" aria-label="公告內容" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedSelect
            options={[
              { value: "info", label: "一般" },
              { value: "success", label: "好消息" },
              { value: "warning", label: "注意" },
            ]}
            value={tone}
            onChange={(v) => setTone(v as Tone)}
          />
          <div className="flex gap-2">
            {current && (
              <Button size="sm" variant="ghost" onClick={() => void save({ announcement: null }, "已撤下公告")}>
                撤下
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={!text.trim()} onClick={() => void save({ announcement: { text: text.trim(), tone } }, "已發布公告")}>
              發布
            </Button>
          </div>
        </div>
      </div>
    </SettingsGroup>
  );
}

function MaintenanceEditor({ current, save }: { current: string | null; save: Save }) {
  const [maint, setMaint] = useState(current ?? "");
  return (
    <SettingsGroup title="維護通知" footer="比公告優先顯示，例如預計停機的時間。">
      <div className="flex flex-col gap-3 py-3">
        <Textarea value={maint} onChange={(e) => setMaint(e.target.value)} maxLength={300} rows={2} placeholder="例如：今晚 23:00–23:30 更新，期間可能連不上" aria-label="維護通知" />
        <div className="flex justify-end gap-2">
          {current && (
            <Button size="sm" variant="ghost" onClick={() => void save({ maintenance: null }, "已撤下維護通知")}>
              撤下
            </Button>
          )}
          <Button size="sm" variant="primary" disabled={!maint.trim()} onClick={() => void save({ maintenance: maint.trim() }, "已發布維護通知")}>
            發布
          </Button>
        </div>
      </div>
    </SettingsGroup>
  );
}
