import { CapabilityIcon, ModelAvatar, getModelDeveloperId, getProviderName } from "@yuhuanowo/yunui/model";
import { type ModelSelectOption } from "@yuhuanowo/yunui/pickers";

/*
 * One adapter from the gateway's model list to YunUI's pickers: the composer's model menu, the admin's
 * default / fast model selects. Each model wears its maker's mark in a rounded tile, is grouped by
 * maker, and shows what it can do (thinking, pictures). The words come from the caller (labels).
 */

interface ModelLike {
  id: string;
  label: string;
  provider?: string;
  /** shows its reasoning */
  thinking?: boolean;
  /** can read pictures */
  images?: boolean;
}

interface ModelOptionLabels {
  /** the group of the default model ("預設") */
  default: string;
  /** a maker we have no name for */
  other: string;
}

interface Opts {
  /** this model leads, in a group of its own (the composer's default) */
  defaultId?: string;
  labels: ModelOptionLabels;
  /** icon size in px */
  size?: number;
}

const maker = (m: ModelLike) => getModelDeveloperId(m.id, m.label);
const providerName = (p: string | undefined, other: string) => (!p || p === "other" ? other : getProviderName(p) || p);

/** The default first, then makers alphabetically (a stable sort keeps the gateway's order within one). */
function ordered(models: readonly ModelLike[], { defaultId, labels }: Opts) {
  return [...models]
    .sort((a, b) => (a.id === defaultId ? -1 : b.id === defaultId ? 1 : providerName(a.provider, labels.other).localeCompare(providerName(b.provider, labels.other))))
    .map((m) => ({ m, group: m.id === defaultId ? "default" : (m.provider ?? "other"), groupLabel: m.id === defaultId ? labels.default : providerName(m.provider, labels.other) }));
}

const icon = (m: ModelLike, size = 18) => <ModelAvatar developer={maker(m)} provider={maker(m)} size={size} />;

/** Options for YunUI's `ModelSelect` (search, groups, capability glyphs; the id is searchable and shown under the name). */
export function toModelOptions(models: readonly ModelLike[], opts: Opts): ModelSelectOption[] {
  return ordered(models, opts).map(({ m, group, groupLabel }) => ({
    id: m.id,
    label: m.label,
    group,
    groupLabel,
    searchText: `${m.id} ${m.provider ?? ""}`,
    icon: icon(m, opts.size),
    detail: m.id !== m.label ? m.id : undefined,
    badges: (
      <>
        {m.thinking && <CapabilityIcon capability="thinking" size={13} />}
        {m.images && <CapabilityIcon capability="vision" size={13} />}
      </>
    ),
  }));
}

/** The same models as the composer's menu items; `note` is the muted line (what this model cannot do). */
export function toComposerModelItems(models: readonly ModelLike[], opts: Opts & { note?: (m: ModelLike) => string | undefined }) {
  return ordered(models, opts).map(({ m, group, groupLabel }) => ({ id: m.id, label: m.label, group, groupLabel, icon: icon(m, opts.size), description: opts.note?.(m) }));
}
