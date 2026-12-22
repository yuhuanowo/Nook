"use client";

import { SegmentedSelect } from "@yuhuanowo/yunui";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AiUsage } from "@/features/admin/AiUsage";
import { CompanionAdmin } from "@/features/admin/CompanionAdmin";
import { Section } from "./parts";

/** Companion: open models, default / fast model, limits, per-person overrides, and who used how much. */
export function CompanionSection() {
  const t = useTranslations("admin");
  const [tab, setTab] = useState("settings");
  return (
    <Section
      title={t("nav.companion")}
      description={t("companion.description")}
      ready
      actions={
        <SegmentedSelect
          options={[
            { value: "settings", label: t("companion.tabs.settings") },
            { value: "usage", label: t("companion.tabs.usage") },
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
