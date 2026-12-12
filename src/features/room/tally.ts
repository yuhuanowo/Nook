import { Flame, Heart, Leaf, Star, type LucideIcon } from "lucide-react";
import type { Tally } from "./store";

/** the round markers other than plain dots (設定 → 計時器 → 每一輪的記號) */
export const TALLY_ICONS: Record<Exclude<Tally, "dot">, LucideIcon> = { flame: Flame, leaf: Leaf, star: Star, heart: Heart };
