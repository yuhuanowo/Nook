// =====================================================
// YunUI — atomic primitives
// =====================================================

// Core barrel (Button, Input, Card, Badge, Dialog, Select, Slider, Progress,
// Tabs, Avatar, Tooltip, Skeleton, Spinner, PageLoader, EmptyState, Motion,
// IconButton, Label, DropdownMenu, plus re-exports of Modal/Sheet/Checkbox/
// ConfirmModal/Combobox).
export * from "./primitives/index";

// Standalone primitives (imported directly in apps, not via the barrel).
export { CustomSelect, type SelectOption } from "./primitives/custom-select";
export { SegmentedSelect, SegmentedMultiSelect, type SegmentedOption } from "./primitives/segmented-select";
export { Toolbar, type ToolbarProps } from "./primitives/toolbar";
export { ToolbarItem, type ToolbarItemProps } from "./primitives/toolbar-item";
export { ChoiceCard, type ChoiceCardProps } from "./primitives/choice-card";
export { PaletteSwatches, type PaletteSwatchesProps } from "./primitives/palette-swatches";
export { NavTabs, type NavTab } from "./primitives/nav-tabs";
export { ShinyButton } from "./primitives/shiny-button";
export { TextShimmer, type TextShimmerProps } from "./primitives/text-shimmer";
export { Marquee } from "./primitives/marquee";
export { BentoGrid, BentoCard } from "./primitives/bento-grid";
export {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
  type CollapsibleProps,
  type CollapsibleContentProps,
  type CollapsibleTriggerProps,
} from "./primitives/collapsible";
export {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverClose,
  PopoverAnchor,
} from "./primitives/popover";
export { ThemeToggle } from "./primitives/theme-toggle";
export { ScrollArea, ScrollBar } from "./primitives/scroll-area";
export { Switch, type SwitchProps } from "./primitives/switch";
export { AnimatedNumber, type AnimatedNumberProps } from "./primitives/animated-number";
export { Sparkline, type SparklineProps, type SparklineTone } from "./primitives/sparkline";
export { Gauge, type GaugeProps, type GaugeTone } from "./primitives/gauge";
export {
  SegmentedBar,
  type SegmentedBarProps,
  type BarSegment,
  type SegmentTone,
} from "./primitives/segmented-bar";
export { FileDropzone, type FileDropzoneProps } from "./primitives/file-dropzone";
export {
  AreaChart,
  type AreaChartProps,
  type AreaChartPoint,
  type AreaChartTone,
} from "./primitives/area-chart";
export {
  TimeSeriesChart,
  type TimeSeriesChartProps,
  type TimeSeriesPoint,
  type TimeSeriesDefinition,
  type TimeSeriesTone,
} from "./primitives/time-series-chart";
export {
  BarChart,
  DonutChart,
  Heatmap,
  type ChartDatum,
  type ChartTone,
  type BarChartProps,
  type DonutChartProps,
  type HeatmapProps,
} from "./primitives/distribution-charts";
export { Toaster, toast } from "./primitives/toast";

// Utilities
export { cn } from "./lib/cn";
export {
  useEscapeKey,
  useDismissOnOutside,
  useBodyScrollLock,
  useModalBehavior,
  useFocusTrap,
  useScrollableTabStop,
} from "./lib/hooks";
// Floating-panel placement. Exported because hand-rolled dropdowns in consumer
// apps hit the same viewport-collision problem this solves, and were otherwise
// left to re-derive it (or ship panels that run off the bottom of a phone).
export { useAnchoredPosition } from "./lib/use-anchored-position";

// Runtime theming (drives the design-token system via data-* attributes)
export {
  applyTheme,
  readTheme,
  useYunUITheme,
  YUNUI_PALETTES,
  YUNUI_THEME_PRESETS,
  type YunUITheme,
  type YunUIPalette,
  type YunUISolid,
  type YunUISurface,
  type YunUIColorScheme,
  type YunUIAccentSource,
  type YunUIThemePreset,
  type YunUIThemePresetName,
} from "./lib/theme";
export {
  CommandPalette,
  useCommandPaletteShortcut,
  type CommandPaletteProps,
  type CommandPaletteItem,
} from "./primitives/command-palette";
