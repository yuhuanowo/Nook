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
      <PopoverContent align="start" side="top" sideOffset={10} collisionPadding={12} className="w-52 min-w-0 px-3 pt-2.5 pb-2" aria-label={t("thinkTitle")}>
        {/* the size of the composer it belongs to: 12px words, a 24px track */}
        <StepSlider className="[zoom:0.857]" label={t("thinkTitle")} steps={THINK_LEVELS.map((l) => ({ value: l, label: name(l) }))} value={value} onValueChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}
