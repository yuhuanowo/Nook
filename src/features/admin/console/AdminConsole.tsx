"use client";

import { useEffect, useState, type ElementType } from "react";
import Link from "next/link";
import { IconButton } from "@yuhuanowo/yunui";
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
const SECTIONS: { title: string; items: { key: Key; label: string; icon: ElementType }[] }[] = [
  {
    title: "網站",
    items: [
      { key: "overview", label: "總覽", icon: LayoutDashboard },
      { key: "users", label: "使用者", icon: Users },
      { key: "community", label: "讀書房與社群", icon: UsersRound },
      { key: "storage", label: "內容與儲存", icon: FolderOpen },
      { key: "companion", label: "讀書夥伴", icon: Bot },
    ],
  },
  {
    title: "設定與紀錄",
    items: [
      { key: "settings", label: "網站設定", icon: Settings2 },
      { key: "system", label: "系統", icon: Server },
      { key: "audit", label: "稽核紀錄", icon: ScrollText },
    ],
  },
];
const KEYS = SECTIONS.flatMap((s) => s.items.map((i) => i.key));
const href = (k: Key) => `/admin?s=${k}`;
const LABEL = Object.fromEntries(SECTIONS.flatMap((s) => s.items.map((i) => [i.key, i.label]))) as Record<Key, string>;

/** /admin: the site's console (YunUI Sidebar + one section at a time, kept in ?s=). */
export const sectionKey = (s: string | null | undefined): Key => (s && (KEYS as string[]).includes(s) ? (s as Key) : "overview");

export function AdminConsole({ admin, initial }: { admin: { name: string; email: string }; initial: string | null }) {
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
    document.title = `${LABEL[key]} · 管理後台 · 窩 Nook`;
  }, [key]);
  const go = (h: string) => {
    const k = new URL(h, location.origin).searchParams.get("s") as Key;
    if (!KEYS.includes(k)) return;
    history.pushState(null, "", h);
    setKey(k);
    setOpen(false);
  };
  return (
    <div className="fixed inset-0 overflow-y-auto bg-background text-foreground" data-admin>
      <Sidebar
        appName="窩 Nook 管理"
        logoSrc="/icons/icon-192.png"
        homeHref="/"
        sections={SECTIONS.map((s) => ({ title: s.title, items: s.items.map((i) => ({ label: i.label, href: href(i.key), icon: i.icon })) }))}
        currentPath={href(key)}
        onNavigate={go}
        isOpen={open}
        onClose={() => setOpen(false)}
        closeLabel="關閉選單"
        footer={
          <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <p className="truncate font-medium text-foreground">{admin.name}</p>
            <p className="truncate">{admin.email}</p>
            <Link href="/" className="mt-2 inline-block underline-offset-4 hover:underline">
              回到房間
            </Link>
          </div>
        }
      />
      <div className="lg:pl-64">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/85 px-4 py-2.5 backdrop-blur lg:hidden">
          <IconButton label="打開選單" icon={<Menu />} onClick={() => setOpen(true)} />
          <span className="text-sm font-semibold">{LABEL[key]}</span>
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
