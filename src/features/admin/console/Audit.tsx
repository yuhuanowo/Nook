"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yuhuanowo/yunui";
import { useTranslations } from "next-intl";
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

/** The stored action names (kept as they are in the database) → the catalogue's keys in admin.audit.actions. */
const ACTION_KEY = {
  "session.revoke": "sessionRevoke",
  "session.revokeAll": "sessionRevokeAll",
  "user.ban": "userBan",
  "user.unban": "userUnban",
  "user.setRole": "userSetRole",
  "user.delete": "userDelete",
  "user.resetLink": "userResetLink",
  "quota.reset": "quotaReset",
  "room.close": "roomClose",
  "group.delete": "groupDelete",
  "friendship.remove": "friendshipRemove",
  "file.retry": "fileRetry",
  "file.delete": "fileDelete",
  "settings.update": "settingsUpdate",
  "companion.settings": "companionSettings",
  "companion.limits": "companionLimits",
  "siteScene.import": "siteSceneImport",
  "siteScene.enable": "siteSceneEnable",
  "siteScene.reorder": "siteSceneReorder",
  "siteScene.delete": "siteSceneDelete",
} as const;
type ActionKey = (typeof ACTION_KEY)[keyof typeof ACTION_KEY];
const actionKey = (a: string): ActionKey | null => (a in ACTION_KEY ? ACTION_KEY[a as keyof typeof ACTION_KEY] : null);

const SETTING_NAMES = ["registrationOpen", "emailLogin", "emailSignUp", "announcement", "maintenance", "defaultSceneId", "defaultHomeWidgets"] as const;
type SettingName = (typeof SETTING_NAMES)[number];
const settingName = (k: string): SettingName | null => ((SETTING_NAMES as readonly string[]).includes(k) ? (k as SettingName) : null);

type T = ReturnType<typeof useTranslations<"admin">>;
const actionLabel = (a: string, t: T) => {
  const key = actionKey(a);
  return key ? t(`audit.actions.${key}`) : a;
};

function describe(e: Entry, t: T) {
  const d = e.detail ?? {};
  const sep = t("common.listSep");
  if (e.action === "user.ban")
    return [d.reason ? t("audit.detail.reason", { reason: String(d.reason) }) : null, d.days ? t("audit.detail.days", { days: Number(d.days) }) : t("audit.detail.noEnd")].filter(Boolean).join(" · ");
  if (e.action === "user.setRole") return d.role === "admin" ? t("audit.detail.makeAdmin") : t("audit.detail.makeUser");
  if (e.action === "settings.update")
    return Object.keys(d)
      .map((k) => {
        const name = settingName(k);
        return name ? t(`audit.settingNames.${name}`) : k;
      })
      .join(sep);
  if (e.action === "companion.settings")
    return Object.entries(d)
      .map(([k, v]) =>
        k === "models"
          ? v === "all"
            ? t("audit.detail.allModels")
            : t("audit.detail.models", { n: Number(v) })
          : k === "defaultModel"
            ? t("audit.detail.defaultModel", { model: String(v) })
            : k === "fastModel"
              ? t("audit.detail.fastModel", { model: v ? String(v) : t("common.auto") })
              : k === "dailyTurns"
                ? t("audit.detail.dailyTurns", { n: Number(v) })
                : k === "dailyUsd"
                  ? t("audit.detail.dailyUsd", { usd: String(v) })
                  : k,
      )
      .join(" · ");
  if (e.action === "companion.limits")
    return Object.entries(d)
      .map(([k, v]) =>
        k === "blocked"
          ? v
            ? t("audit.detail.paused")
            : t("audit.detail.resumed")
          : k === "limitTurns"
            ? v == null
              ? t("audit.detail.turnsDefault")
              : t("audit.detail.dailyTurns", { n: Number(v) })
            : k === "limitUsd"
              ? v == null
                ? t("audit.detail.usdDefault")
                : t("audit.detail.dailyUsd", { usd: String(v) })
              : k,
      )
      .join(" · ");
  return "";
}

export function AuditSection() {
  const t = useTranslations("admin");
  const { data, error, loading, reload } = useAdmin<{ entries: Entry[] }>("/api/admin/audit?limit=200");
  return (
    <Section title={t("nav.audit")} description={t("audit.description")} onReload={reload} loading={loading} error={error} ready={!!data}>
      <div className={`card overflow-x-auto max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)]`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("audit.cols.time")}</TableHead>
              <TableHead>{t("audit.cols.actor")}</TableHead>
              <TableHead>{t("audit.cols.action")}</TableHead>
              <TableHead>{t("audit.cols.target")}</TableHead>
              <TableHead>{t("audit.cols.details")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data?.entries ?? []).map((e) => (
              <TableRow key={e.id} data-audit={e.action}>
                <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(e.at)}</TableCell>
                <TableCell className="whitespace-nowrap">{e.actorEmail}</TableCell>
                <TableCell className="whitespace-nowrap">{actionLabel(e.action, t)}</TableCell>
                <TableCell className="max-w-56 truncate text-muted-foreground">{e.targetLabel ?? e.targetId ?? "—"}</TableCell>
                <TableCell className="max-w-72 truncate text-muted-foreground">{describe(e, t) || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data && data.entries.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("audit.empty")}</p>}
      </div>
    </Section>
  );
}
