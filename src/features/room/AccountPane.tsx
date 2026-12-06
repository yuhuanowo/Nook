"use client";

import { useEffect, useState } from "react";
import { KeyRound, LogOut, Trash2, UserRound } from "lucide-react";
import { Button, EmptyState, IconButton, Input, Label, SegmentedSelect, toast } from "@yuhuanowo/yunui";
import { linkSocial, listAccounts, signIn, signOut, signUp, useSession } from "@/lib/auth/client";
import type { ProviderInfo } from "@/lib/auth/providers";
import { useSessionUser } from "@/lib/auth/session-client";

const H = ({ children }: { children: React.ReactNode }) => <Label className="mt-6 mb-2 block first:mt-0">{children}</Label>;

interface AuthStatus {
  enabled: boolean;
  providers: ProviderInfo[];
  devEmail: boolean;
}

/** Brand marks (single colour, follow the button's text colour). */
function ProviderIcon({ kind }: { kind: ProviderInfo["kind"] }) {
  const d: Record<string, string> = {
    google:
      "M12.48 10.92v3.28h7.84c-.24 1.84-.85 3.18-1.73 4.1-1.07 1.07-2.75 2.25-5.69 2.25-4.53 0-8.07-3.66-8.07-8.18 0-4.53 3.54-8.18 8.07-8.18 2.44 0 4.23.96 5.55 2.2l2.31-2.31C18.92 2.18 16.18.8 12.48.8 5.86.8.31 6.2.31 12.81s5.55 12 12.17 12c3.58 0 6.28-1.17 8.39-3.37 2.17-2.17 2.84-5.21 2.84-7.66 0-.76-.05-1.47-.17-2.06H12.48z",
    github:
      "M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.81 1.3 3.5 1 .1-.78.42-1.31.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3",
    discord:
      "M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.44.87-.61 1.25a18.27 18.27 0 0 0-5.49 0 12.64 12.64 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.89 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01l.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.36 1.22 1.99a.08.08 0 0 0 .08.03 19.84 19.84 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03zM8.02 15.33c-1.18 0-2.16-1.09-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.33-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.15-1.09-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.33-.95 2.42-2.16 2.42z",
  };
  if (kind === "oidc") return <KeyRound className="size-4" />;
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d={d[kind]} />
    </svg>
  );
}

function useAuthStatus() {
  const [s, set] = useState<AuthStatus | null>(null);
  useEffect(() => {
    fetch("/api/auth-status")
      .then((r) => r.json())
      .then(set)
      .catch(() => set({ enabled: false, providers: [], devEmail: false }));
  }, []);
  return s;
}

/** Sign in / out. Lives in its own chunk so the Better Auth client never loads for people who don't open it. */
export function AccountPane() {
  const { data, isPending, refetch } = useSession();
  const user = data?.user;
  const status = useAuthStatus();
  const after = async () => {
    await refetch?.();
    await useSessionUser.getState().refresh();
  };

  if (status && !status.enabled && !user)
    return (
      <EmptyState
        icon={<UserRound className="size-5" />}
        title="帳號功能還沒開放"
        description="現在不用登入：任務、紀錄和設定都存在這台裝置，換瀏覽器或清除資料前都會留著。"
      />
    );

  return (
    <>
      {user ? (
        <div className="space-y-3">
          <p className="text-sm">
            已登入：<b>{user.name || user.email}</b>
          </p>
          <p className="text-xs text-muted-foreground">任務、紀錄和組合會在你的裝置之間同步；可以加好友、加入讀書群組。</p>
          {status && <LinkedAccounts providers={status.providers} />}
          <CompanionMemory />
          <Button
            variant="secondary"
            onClick={async () => {
              await signOut();
              await after();
            }}
          >
            <LogOut className="size-4" />
            登出
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="mb-3 text-xs text-muted-foreground">現在資料存在這台裝置。登入後可以跨裝置同步、加好友、加入讀書群組。</p>
          {status?.providers.map((p) => (
            <Button
              key={p.id}
              className="w-full"
              variant="secondary"
              disabled={isPending}
              onClick={async () => {
                const r = await signIn.social({ provider: p.id, callbackURL: location.pathname }).catch((e: Error) => ({ error: e }));
                if (r && "error" in r && r.error) toast.error("登入失敗", r.error.message ?? "請稍後再試。");
              }}
            >
              <ProviderIcon kind={p.kind} />
              用 {p.name} 登入
            </Button>
          ))}
          {status?.devEmail && <DevEmailLogin onDone={after} />}
          {status && status.providers.length === 0 && !status.devEmail && (
            <p className="text-xs text-muted-foreground">這個網站還沒設定登入方式（需要 Google、GitHub、Discord 或 OIDC 的 OAuth 設定）。</p>
          )}
        </div>
      )}
    </>
  );
}

/** Email + password, only in local development (no OAuth apps needed to test accounts). */
function DevEmailLogin({ onDone }: { onDone: () => Promise<void> }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-2 rounded-xl border border-dashed border-border p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r =
          mode === "up"
            ? await signUp.email({ email, password, name: name || email.split("@")[0] })
            : await signIn.email({ email, password });
        setBusy(false);
        if (r.error) return toast.error(mode === "up" ? "註冊失敗" : "登入失敗", r.error.message ?? "");
        toast.success(mode === "up" ? "已建立帳號" : "已登入");
        await onDone();
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">開發用：Email 登入</span>
        <SegmentedSelect
          options={[
            { value: "in", label: "登入" },
            { value: "up", label: "註冊" },
          ]}
          value={mode}
          onChange={(v) => setMode(v as "in" | "up")}
        />
      </div>
      {mode === "up" && <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="名字" aria-label="名字" />}
      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email" aria-label="email" required />
      <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="密碼（至少 8 字）" aria-label="密碼" minLength={8} required />
      <Button type="submit" variant="primary" className="w-full" loading={busy}>
        {mode === "up" ? "註冊" : "登入"}
      </Button>
    </form>
  );
}

/** Which sign-in methods are attached to this account; attach more so any of them gets you in. */
function LinkedAccounts({ providers }: { providers: ProviderInfo[] }) {
  const [linked, setLinked] = useState<string[] | null>(null);
  useEffect(() => {
    listAccounts()
      .then((r) => setLinked((r.data ?? []).map((a: { providerId: string }) => a.providerId)))
      .catch(() => setLinked([]));
  }, []);
  if (!linked || providers.length === 0) return null;
  return (
    <div>
      <H>登入方式</H>
      <ul className="space-y-1.5">
        {providers.map((p) => {
          const on = linked.includes(p.id);
          return (
            <li key={p.id} className="flex h-10 items-center gap-2.5 rounded-xl border border-border px-3 text-sm">
              <ProviderIcon kind={p.kind} />
              <span className="flex-1">{p.name}</span>
              {on ? (
                <span className="text-xs text-muted-foreground">已連結</span>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const r = await linkSocial({ provider: p.id, callbackURL: location.pathname }).catch((e: Error) => ({ error: e }));
                    if (r && "error" in r && r.error) toast.error("連結失敗", r.error.message ?? "請稍後再試。");
                  }}
                >
                  連結
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Everything the companion keeps about you, each line erasable. */
function CompanionMemory() {
  const [items, setItems] = useState<{ key: string; value: string }[] | null>(null);
  useEffect(() => {
    fetch("/api/agent/memory")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j: { items: { key: string; value: string }[] }) => setItems(j.items))
      .catch(() => setItems([]));
  }, []);
  const del = async (key?: string) => {
    const r = await fetch(`/api/agent/memory${key ? `?key=${encodeURIComponent(key)}` : ""}`, { method: "DELETE" });
    if (r.ok) setItems(((await r.json()) as { items: { key: string; value: string }[] }).items);
  };
  if (!items) return null;
  return (
    <div>
      <div className="mt-6 mb-2 flex items-center justify-between">
        <Label>讀書夥伴記得的事</Label>
        {items.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => void del()}>
            全部忘掉
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">還沒有。跟夥伴說你的考試日期、科系或讀書習慣，它會記下來，下次直接用上。</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {items.map((m) => (
            <li key={m.key} className="flex items-start gap-2 py-2 pr-1 pl-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">{m.key}</p>
                <p className="break-words">{m.value}</p>
              </div>
              <IconButton label={`忘掉「${m.key}」`} icon={<Trash2 />} onClick={() => void del(m.key)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
