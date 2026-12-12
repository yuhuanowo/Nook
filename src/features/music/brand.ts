import type { BrandId } from "@yuhuanowo/yunui/patterns";
import type { LinkPlatform } from "@/engines/music/sources/links";

/** Which YunUI brand mark a pasted music link wears. */
export const LINK_BRAND: Record<LinkPlatform, BrandId> = { youtube: "youtube", spotify: "spotify", soundcloud: "soundcloud", apple: "appleMusic", netease: "netease" };
