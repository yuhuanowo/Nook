"use client";

import { SegmentedSelect } from "@yuhuanowo/yunui";
import { useState } from "react";
import { AiUsage } from "@/features/admin/AiUsage";
import { CompanionAdmin } from "@/features/admin/CompanionAdmin";
import { Section } from "./parts";

/** 讀書夥伴: open models, default / fast model, limits, per-person overrides, and who used how much. */
export function CompanionSection() {
  const [tab, setTab] = useState("settings");
  return (
    <Section
      title="讀書夥伴"
      description="開放哪些模型、預設模型、每人額度，以及大家用了多少。"
      ready
      actions={
        <SegmentedSelect
          options={[
            { value: "settings", label: "設定" },
            { value: "usage", label: "用量" },
          ]}
          value={tab}
          onChange={setTab}
        />
      }
    >
      {tab === "settings" ? <CompanionAdmin /> : <AiUsage />}
    </Section>
  );
}
