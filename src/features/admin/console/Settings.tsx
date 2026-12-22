"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge, Button, Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SegmentedSelect, Switch, Textarea } from "@yuhuanowo/yunui";
import { IconTile, OAUTH_ICONS, SettingRow, SettingsGroup } from "@yuhuanowo/yunui/patterns";
import { KeyRound } from "lucide-react";
import { allSpriteScenes, spriteName } from "@/engines/scene/sprite/scenes";
import { useSiteScenes } from "@/engines/scene/sprite/use-site-scenes";
import { GRADIENT_PREFIX, GRADIENTS } from "@/engines/scene/gradient/presets";
import { useSceneText } from "@/engines/scene/text-hooks";
import { WIDGETS } from "@/features/widgets/widgets";
import { act, useAdmin } from "./api";
import { Section } from "./parts";

type Tone = "info" | "warning" | "success";
interface SiteSettings {
  registrationOpen: boolean;
  emailLogin: boolean;
  emailSignUp: boolean;
  announcement: { text: string; tone: Tone } | null;
  maintenance: string | null;
  defaultSceneId: string | null;
  defaultHomeWidgets: string[] | null;
}
interface Payload {
  settings: SiteSettings;
  defaults: SiteSettings;
  oauth: { configured: { id: string; name: string }[]; missing: { id: string; name: string }[]; callbackBase: string | null };
  mail: "resend" | "smtp" | null;
}

const gradientIds = () => GRADIENTS.map((g) => ({ id: `${GRADIENT_PREFIX}${g.id}`, kind: "gradient" as const, gid: g.id }));

export function SettingsSection() {
  const t = useTranslations("admin");
  const st = useSceneText();
  const lang = useLocale() as "zh-TW" | "en";
  const { data, error, loading, reload } = useAdmin<Payload>("/api/admin/settings");
  const s = data?.settings;
  const save = async (patch: Partial<SiteSettings>, ok: string) => (await act("/api/admin/settings", patch, ok, "PATCH")) && reload();
  const widgets = s?.defaultHomeWidgets ?? [];
  useSiteScenes();
  const SCENE_IDS = [...allSpriteScenes().map((s) => ({ id: s.id, kind: "sprite" as const, sprite: s })), ...gradientIds()];
  const sceneName = (x: (typeof SCENE_IDS)[number]) => (x.kind === "sprite" ? spriteName(x.sprite, lang) : st(`gradients.${x.gid}.name`));
  return (
    <Section title={t("nav.settings")} description={t("settings.description")} onReload={reload} loading={loading} error={error} ready={!!s}>
      {s && data && (
        <div className="flex flex-col gap-6">
          <SettingsGroup title={t("settings.account")}>
            <SettingRow
              stack={false}
              title={t("settings.signUps.title")}
              description={t("settings.signUps.desc")}
              control={
                <Switch
                  label={t("settings.signUps.label")}
                  checked={s.registrationOpen}
                  onCheckedChange={(v) => void save({ registrationOpen: v }, v ? t("settings.toasts.signUpsOn") : t("settings.toasts.signUpsOff"))}
                />
              }
            />
            <SettingRow
              stack={false}
              title={t("settings.emailSignIn.title")}
              description={t("settings.emailSignIn.desc")}
              control={
                <Switch
                  label={t("settings.emailSignIn.label")}
                  checked={s.emailLogin}
                  onCheckedChange={(v) => void save({ emailLogin: v }, v ? t("settings.toasts.emailOn") : t("settings.toasts.emailOff"))}
                />
              }
            />
            <SettingRow
              stack={false}
              title={
                <span className="flex items-center gap-2">
                  {t("settings.emailSignUp.title")}
                  <Badge variant={data.mail ? "secondary" : "outline"}>{data.mail ? t(`settings.emailSignUp.via.${data.mail}`) : t("settings.emailSignUp.noMail")}</Badge>
                </span>
              }
              description={data.mail ? t("settings.emailSignUp.desc") : t("settings.emailSignUp.descNoMail")}
              control={
                <Switch
                  label={t("settings.emailSignUp.label")}
                  checked={s.emailSignUp}
                  disabled={!s.emailLogin}
                  onCheckedChange={(v) => void save({ emailSignUp: v }, v ? t("settings.toasts.emailSignUpOn") : t("settings.toasts.emailSignUpOff"))}
                />
              }
            />
          </SettingsGroup>
          <SettingsGroup
            title={t("settings.oauth.group")}
            footer={data.oauth.callbackBase ? t("settings.oauth.footer", { url: t("settings.oauth.callbackPattern", { base: data.oauth.callbackBase }) }) : undefined}
          >
            {[...data.oauth.configured.map((p) => ({ ...p, on: true })), ...data.oauth.missing.map((p) => ({ ...p, on: false }))].map((p) => (
              <SettingRow
                stack={false}
                key={p.id}
                title={
                  <span className="flex items-center gap-2.5">
                    <IconTile size={28}>{(OAUTH_ICONS as Record<string, React.ReactNode>)[p.id] ?? <KeyRound />}</IconTile>
                    {p.name}
                  </span>
                }
                description={data.oauth.callbackBase ? <span className="font-mono text-xs">{`${data.oauth.callbackBase}/${p.id}`}</span> : undefined}
                control={p.on ? <Badge variant="secondary">{t("settings.oauth.configured")}</Badge> : <Badge variant="outline">{t("settings.oauth.missing")}</Badge>}
              />
            ))}
            {data.oauth.configured.length + data.oauth.missing.length === 0 && <p className="py-3 text-sm text-muted-foreground">{t("settings.oauth.none")}</p>}
          </SettingsGroup>
          <AnnouncementEditor key={`a:${s.announcement?.text ?? ""}:${s.announcement?.tone ?? ""}`} current={s.announcement} save={save} />
          <MaintenanceEditor key={`m:${s.maintenance ?? ""}`} current={s.maintenance} save={save} />
          <SettingsGroup title={t("settings.newcomers.title")} footer={t("settings.newcomers.footer")}>
            <SettingRow
              stack={false}
              title={t("settings.newcomers.defaultScene.title")}
              control={
                <Select value={s.defaultSceneId ?? "__none"} onValueChange={(v) => void save({ defaultSceneId: v === "__none" ? null : v }, t("settings.newcomers.defaultScene.saved"))}>
                  <SelectTrigger className="w-52" aria-label={t("settings.newcomers.defaultScene.aria")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">{t("settings.newcomers.defaultScene.none")}</SelectItem>
                    {SCENE_IDS.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {sceneName(x)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            />
            <div className="py-3">
              <p className="text-sm font-medium">{t("settings.newcomers.widgets.title")}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("settings.newcomers.widgets.desc")}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {WIDGETS.map((w) => (
                  <label key={w.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={widgets.includes(w.id)}
                      onCheckedChange={(on) => {
                        const next = on ? [...widgets, w.id] : widgets.filter((x) => x !== w.id);
                        void save({ defaultHomeWidgets: next.length ? next.slice(0, 12) : null }, t("settings.newcomers.widgets.saved"));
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
  const t = useTranslations("admin");
  const [text, setText] = useState(current?.text ?? "");
  const [tone, setTone] = useState<Tone>(current?.tone ?? "info");
  return (
    <SettingsGroup title={t("settings.announcement.title")} footer={t("settings.announcement.footer")}>
      <div className="flex flex-col gap-3 py-3">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={200} rows={2} placeholder={t("settings.announcement.placeholder")} aria-label={t("settings.announcement.aria")} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedSelect
            options={[
              { value: "info", label: t("settings.announcement.tone.info") },
              { value: "success", label: t("settings.announcement.tone.success") },
              { value: "warning", label: t("settings.announcement.tone.warning") },
            ]}
            value={tone}
            onChange={(v) => setTone(v as Tone)}
          />
          <div className="flex gap-2">
            {current && (
              <Button size="sm" variant="ghost" onClick={() => void save({ announcement: null }, t("settings.announcement.removed"))}>
                {t("settings.announcement.remove")}
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={!text.trim()} onClick={() => void save({ announcement: { text: text.trim(), tone } }, t("settings.announcement.published"))}>
              {t("settings.announcement.publish")}
            </Button>
          </div>
        </div>
      </div>
    </SettingsGroup>
  );
}

function MaintenanceEditor({ current, save }: { current: string | null; save: Save }) {
  const t = useTranslations("admin");
  const [maint, setMaint] = useState(current ?? "");
  return (
    <SettingsGroup title={t("settings.maintenance.title")} footer={t("settings.maintenance.footer")}>
      <div className="flex flex-col gap-3 py-3">
        <Textarea value={maint} onChange={(e) => setMaint(e.target.value)} maxLength={300} rows={2} placeholder={t("settings.maintenance.placeholder")} aria-label={t("settings.maintenance.aria")} />
        <div className="flex justify-end gap-2">
          {current && (
            <Button size="sm" variant="ghost" onClick={() => void save({ maintenance: null }, t("settings.maintenance.removed"))}>
              {t("settings.maintenance.remove")}
            </Button>
          )}
          <Button size="sm" variant="primary" disabled={!maint.trim()} onClick={() => void save({ maintenance: maint.trim() }, t("settings.maintenance.published"))}>
            {t("settings.maintenance.publish")}
          </Button>
        </div>
      </div>
    </SettingsGroup>
  );
}
