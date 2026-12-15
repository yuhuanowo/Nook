"use client";

import { useEffect, useState, type ElementType } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { IconButton, Toaster } from "@yuhuanowo/yunui";
import { Sidebar } from "@yuhuanowo/yunui/patterns";
import { Bot, FolderOpen, LayoutDashboard, Menu, ScrollText, Server, Settings2, Users, UsersRound } from "lucide-react";
import { OverviewSection } from "./Overview";
import { UsersSection } from "./Users";
import { CommunitySection } from "./Community";
import { StorageSection } from "./Storage";
import { CompanionSection } from "./Companion";
import { SettingsSection } from "./Settings";
import { SystemSection } from "./System";
import { AuditSection } from "./Audit";

type Key = "overview" | "users" | "community" | "storage" | "companion" | "settings" | "system" | "audit";
const GROUPS: { title: "sites" | "records"; items: { key: Key; icon: ElementType }[] }[] = [
  {
    title: "sites",
    items: [
      { key: "overview", icon: LayoutDashboard },
      { key: "users", icon: Users },
      { key: "community", icon: UsersRound },
      { key: "storage", icon: FolderOpen },
      { key: "companion", icon: Bot },
    ],
  },
  {
    title: "records",
    items: [
      { key: "settings", icon: Settings2 },
      { key: "system", icon: Server },
      { key: "audit", icon: ScrollText },
    ],
  },
];
const KEYS = GROUPS.flatMap((s) => s.items.map((i) => i.key));
const href = (k: Key) => `/admin?s=${k}`;

/** /admin: the site's console (YunUI Sidebar + one section at a time, kept in ?s=). */
const sectionKey = (s: string | null | undefined): Key => (s && (KEYS as string[]).includes(s) ? (s as Key) : "overview");

export function AdminConsole({ admin, initial }: { admin: { name: string; email: string }; initial: string | null }) {
  const t = useTranslations("admin");
  const [key, setKey] = useState<Key>(() => sectionKey(initial));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const pop = () => {
      const s = new URLSearchParams(location.search).get("s") as Key | null;
      setKey(s && KEYS.includes(s) ? s : "overview");
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    document.title = t("docTitle", { section: t(`nav.${key}`) });
  }, [key, t]);
  const go = (h: string) => {
    const k = new URL(h, location.origin).searchParams.get("s") as Key;
    if (!KEYS.includes(k)) return;
    history.pushState(null, "", h);
    setKey(k);
    setOpen(false);
  };
  return (
    <div className="fixed inset-0 overflow-y-auto bg-background text-foreground" data-admin>
      {/* the room mounts its own; without this every toast here (a failed save included) went unseen */}
      <Toaster position="top-center" theme="dark" />
      <Sidebar
        appName={t("appName")}
        logoSrc="/icons/icon-192.png"
        homeHref="/"
        sections={GROUPS.map((s) => ({
          title: t(`nav.${s.title}`),
          items: s.items.map((i) => ({ label: t(`nav.${i.key}`), href: href(i.key), icon: i.icon })),
        }))}
        currentPath={href(key)}
        onNavigate={go}
        isOpen={open}
        onClose={() => setOpen(false)}
        closeLabel={t("shell.close")}
        footer={
          <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <p className="truncate font-medium text-foreground">{admin.name}</p>
            <p className="truncate">{admin.email}</p>
            <Link href="/" className="mt-2 inline-block underline-offset-4 hover:underline">
              {t("shell.back")}
            </Link>
          </div>
        }
      />
      <div className="lg:pl-64">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/85 px-4 py-2.5 backdrop-blur lg:hidden">
          <IconButton label={t("shell.open")} icon={<Menu />} onClick={() => setOpen(true)} />
          <span className="text-sm font-semibold">{t(`nav.${key}`)}</span>
        </div>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {key === "overview" && <OverviewSection />}
          {key === "users" && <UsersSection />}
          {key === "community" && <CommunitySection />}
          {key === "storage" && <StorageSection />}
          {key === "companion" && <CompanionSection />}
          {key === "settings" && <SettingsSection />}
          {key === "system" && <SystemSection />}
          {key === "audit" && <AuditSection />}
        </main>
      </div>
    </div>
  );
}
