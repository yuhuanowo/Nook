"use client";

import { useEffect, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { Button, EmptyState, Label, toast } from "@yuhuanowo/yunui";
import { signIn, signOut, useSession } from "@/lib/auth/client";

const H = ({ children }: { children: React.ReactNode }) => <Label className="mt-6 mb-2 block first:mt-0">{children}</Label>;

/** Sign in / out. Lives in its own chunk so the Better Auth client never loads for people who don't open it. */
async function login(provider: "google" | "github") {
  try {
    const r = await signIn.social({ provider });
    if (r?.error) throw new Error(r.error.message);
  } catch {
    toast.error("登入暫時無法使用", "帳號系統還沒開，資料會先存在這台裝置。");
  }
}

function useAuthEnabled() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/auth-status")
      .then((r) => r.json())
      .then((j: { enabled: boolean }) => setEnabled(j.enabled))
      .catch(() => setEnabled(false));
  }, []);
  return enabled;
}

export function AccountPane() {
  const { data, isPending } = useSession();
  const user = data?.user;
  const enabled = useAuthEnabled();
  if (enabled === false && !user)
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
          <p className="text-xs text-muted-foreground">任務、紀錄和組合會在你的裝置之間同步。</p>
          <Button variant="secondary" onClick={() => void signOut()}>
            <LogOut className="size-4" />
            登出
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-muted-foreground">不登入也能用，資料存在這台裝置。登入後可以跨裝置同步、加入讀書房。</p>
          <Button className="w-full" variant="secondary" disabled={isPending} onClick={() => void login("google")}>
            用 Google 登入
          </Button>
          <Button className="w-full" variant="secondary" disabled={isPending} onClick={() => void login("github")}>
            用 GitHub 登入
          </Button>
        </div>
      )}
    </>
  );
}

