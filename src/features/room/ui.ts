/**
 * Class strings for YunUI components in the room. Passed through `className`
 * so tailwind-merge replaces YunUI's defaults (padding, radius, hover colours)
 * instead of fighting them in CSS. Values: docs/research/pro-study.md §6.
 */

/** 36px dock chip: 35% dark, no blur; accent only while hovered / active. */
export const BTN =
  "grid h-9 min-w-9 max-sm:h-[34px] max-sm:min-w-[34px] place-items-center rounded-[12px] border border-transparent bg-[var(--nook-chip)] p-0 text-white transition-all duration-[175ms] ease-in-out hover:border-[var(--nook-accent)] hover:bg-[var(--nook-accent)] hover:text-[var(--nook-accent-ink)]";
export const BTN_ON = "border-[var(--nook-accent)] bg-[var(--nook-accent)] text-[var(--nook-accent-ink)]";

/** 52px timer controls (these sit over the scene centre, so they get a light blur). */
export const BIG_BTN =
  "grid size-[52px] place-items-center rounded-[12px] bg-[var(--nook-chip)] p-0 text-white backdrop-blur-[10px] transition-all duration-[175ms] ease-in-out hover:bg-[var(--nook-accent)] hover:text-[var(--nook-accent-ink)] disabled:opacity-40";

/** The one panel surface (popovers). */
export const PANEL =
  "rounded-[16px] border border-[var(--nook-line)] bg-[var(--nook-panel)] p-5 text-white shadow-[0_20px_50px_rgb(0_0_0/.35)] backdrop-blur-[4px]";

/** Flocus-style text tabs on YunUI Tabs: no pill, inactive at half white. */
export const TEXT_TABS_LIST = "h-auto gap-4 overflow-visible rounded-none bg-transparent p-0";
export const TEXT_TAB =
  "rounded-none p-0 font-bold transition-colors duration-150 data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-white/45 data-[state=inactive]:hover:text-white/80";

/** Reset YunUI Button's `.btn` box so a product surface can draw itself. */
export const BARE = "h-auto gap-0 rounded-none border-0 bg-transparent p-0 font-normal text-inherit shadow-none hover:bg-transparent";
