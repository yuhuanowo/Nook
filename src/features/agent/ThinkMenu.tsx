"use client";

import { useTranslations } from "next-intl";
import { Brain } from "lucide-react";
import { IconButton, Popover, PopoverContent, PopoverTrigger, StepSlider } from "@yuhuanowo/yunui";
import { THINK_LEVELS, type ThinkLevel } from "@/lib/agent/think";

/** How much the companion thinks before it answers: off, or one of the Agent SDK's effort levels. */
export function ThinkMenu({ value, onChange }: { value: ThinkLevel; onChange: (v: ThinkLevel) => void }) {
  const t = useTranslations("companion.composer");
  const name = (l: ThinkLevel) => t(`thinkLevels.${l}`);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton label={t("think", { level: name(value) })} icon={<Brain className="size-4" />} className="p-1.5" pressed={value !== "off"} />
      </PopoverTrigger>
      <PopoverContent align="start" side="top" sideOffset={10} collisionPadding={12} className="w-[min(16.5rem,calc(100vw-1.5rem))] px-4 pt-3 pb-3.5" aria-label={t("thinkTitle")}>
        <StepSlider label={t("thinkTitle")} steps={THINK_LEVELS.map((l) => ({ value: l, label: name(l) }))} value={value} onValueChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}
