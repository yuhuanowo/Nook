"use client";

import { useEffect, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { Button, EmptyState, Input, Label, SegmentedSelect, toast } from "@yuhuanowo/yunui";
import { signIn, signOut, signUp, useSession } from "@/lib/auth/client";
import { useSessionUser } from "@/lib/auth/session-client";

const H = ({ children }: { children: React.ReactNode }) => <Label className="mt-6 mb-2 block first:mt-0">{children}</Label>;

interface AuthStatus {
  enabled: boolean;
  providers: string[];
  devEmail: boolean;
}

const PROVIDER_NAME: Record<string, string> = { google: "Google", github: "GitHub" };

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
      <H>帳號</H>
      {user ? (
        <div className="space-y-3">
          <p className="text-sm">
            已登入：<b>{user.name || user.email}</b>
          </p>
          <p className="text-xs text-muted-foreground">任務、紀錄和組合會在你的裝置之間同步；可以加好友、加入讀書群組。</p>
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
          <p className="text-xs text-muted-foreground">不登入也能用，資料存在這台裝置。登入後可以跨裝置同步、加好友、加入讀書群組。</p>
          {status?.providers.map((p) => (
            <Button
              key={p}
              className="w-full"
              variant="secondary"
              disabled={isPending}
              onClick={async () => {
                const r = await signIn.social({ provider: p as "google" | "github" }).catch((e: Error) => ({ error: e }));
                if (r && "error" in r && r.error) toast.error("登入失敗", r.error.message ?? "請稍後再試。");
              }}
            >
              用 {PROVIDER_NAME[p] ?? p} 登入
            </Button>
          ))}
          {status?.devEmail && <DevEmailLogin onDone={after} />}
          {status && status.providers.length === 0 && !status.devEmail && (
            <p className="text-xs text-muted-foreground">這個網站還沒設定登入方式（需要 Google 或 GitHub 的 OAuth 設定）。</p>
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
