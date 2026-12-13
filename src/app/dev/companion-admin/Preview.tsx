"use client";

import { SegmentedSelect } from "@yuhuanowo/yunui";
import { useState } from "react";
import { AiUsage } from "@/features/admin/AiUsage";
import { CompanionAdmin } from "@/features/admin/CompanionAdmin";

export function Preview() {
  const [tab, setTab] = useState("settings");
  return (
    <main className="fixed inset-0 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold">讀書夥伴 · 管理（預覽）</h1>
          <SegmentedSelect
            options={[
              { value: "settings", label: "設定" },
              { value: "usage", label: "用量" },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
        {tab === "settings" ? <CompanionAdmin /> : <AiUsage />}
      </div>
    </main>
  );
}
