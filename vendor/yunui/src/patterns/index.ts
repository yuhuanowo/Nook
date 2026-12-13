// yunui/patterns — mid-coupling page-level components.
// Framework deps (routing / i18n / images) are injected via yunui/adapters;
// app data is passed in as props.

// Landing
export { BackgroundEffects } from "./background-effects";
export { CodeDemo } from "./code-demo";
export { FAQ, type FAQItem, type FAQProps } from "./faq";

// Code
export { CodeBlock } from "./code-block";

// Docs
export { LLMCopyButton, ViewOptions } from "./docs-page-actions";

// Blog
export { BlogCard } from "./blog-card";
export { BlogPostHeader } from "./blog-post-header";
export { BlogPagination } from "./blog-pagination";
export { ReadingProgress } from "./reading-progress";
export { SimplePagination } from "./simple-pagination";
export { CategoryFilter } from "./category-filter";

// Layout / app chrome
// Same generic navbar implementation; /ai remains a compatible import.
export { Navbar, type NavLink } from "../ai/navbar";
export {
  Sidebar,
  type SidebarProps,
  type SidebarSection,
  type SidebarNavItem,
} from "./sidebar";
export { PageHeader } from "./page-header";
export { PageLayout, type PageLayoutProps } from "./page-layout";
// Footer also lives in yunui/ai, but it's a page-level chrome pattern consumers
// reasonably reach for here too — re-export so both import paths resolve.
export { Footer, type FooterProps, type FooterSection, type FooterLink, type FooterSocial } from "../ai/footer";
export { PageLoadingState, PageErrorState, PageEmptyState } from "./page-state";
export { StatCard } from "./stat-card";
export { FellowsBanner, type FellowsBannerProps } from "./fellows-banner";
export { ErrorBoundary, type ErrorBoundaryLabels } from "./error-boundary";
export { AccountLockedCard, type AccountLockedCardProps } from "./account-locked-card";
export {
  MediaPageHeader,
  MediaEmptyState,
  MediaLoadingState,
  MediaErrorState,
} from "./media-page-header";

// Badges
export {
  FellowBadge,
  CapabilityBadge,
  StatusBadge,
  SourceBadge,
  ActiveBadge,
  DeprecatedBadge,
} from "./badges";

// Feature-locked state — the centered "feature unavailable" screen.
export { FeatureLockedState, type FeatureLockedStateProps } from "./feature-locked-state";

// Session item — a row in an active-sessions / signed-in-devices list.
export { SessionItem, type SessionItemProps } from "./session-item";
export { NavStateIndicator, type NavStateIndicatorProps } from "./nav-state-indicator";

// Metric bar — a labelled row with a proportion bar (spend/usage breakdowns).
export { MetricBar, type MetricBarProps } from "./metric-bar";
export { AudioPlayer, type AudioPlayerProps } from "./audio-player";
export {
  MediaGallery,
  type MediaGalleryProps,
  type MediaResult,
  type MediaStatus,
  type MediaGalleryLabels,
} from "./media-gallery";

// Banner — tinted horizontal banner row (announcements / releases / verification).
export { Banner, type BannerProps, type BannerTone } from "./banner";

// Notifications — presentational bell + row + dropdown panel (host owns data).
export {
  NotificationBell,
  type NotificationBellProps,
  NotificationItem,
  type NotificationItemProps,
  NotificationPanel,
  type NotificationPanelProps,
} from "./notification";

// Settings / profile rows.
export { SettingRow, SettingsGroup, type SettingRowProps, type SettingsGroupProps } from "./setting-row";
export {
  SettingsShell,
  type SettingsShellProps,
  type SettingsNavGroup,
  type SettingsNavItem,
} from "./settings-shell";
export { LinkRow, type LinkRowProps } from "./link-row";
export { ConnectedAccountRow, type ConnectedAccountRowProps } from "./connected-account-row";

// Avatar uploader — clickable avatar with file picker + upload spinner.
export { AvatarUploader, type AvatarUploaderProps } from "./avatar-uploader";

// Marketing section rhythm — eyebrow pill + title + subcopy.
export {
  SectionHeading,
  Eyebrow,
  type SectionHeadingProps,
  type EyebrowProps,
} from "./section-heading";

// Marketing kit — extracted from Yunxin's landing and Fellows pages.
export { FeatureCard, type FeatureCardProps } from "./feature-card";
export {
  MembershipCard,
  type MembershipCardProps,
  type MembershipCardStat,
} from "./membership-card";
export { CTASection, type CTASectionProps } from "./cta-section";
export { PullQuote, type PullQuoteProps } from "./pull-quote";
export { MarketingHero, HeroAccent, type MarketingHeroProps } from "./marketing-hero";
export {
  ProseArticle,
  BackLink,
  type ProseArticleProps,
  type BackLinkProps,
} from "./prose-article";

// App shells — extracted from Yunxin's auth flows and dashboard pages.
export { AuthShell, type AuthShellProps } from "./auth-shell";
export { OAuthButtons, OAUTH_ICONS, type OAuthButtonsProps, type OAuthProvider } from "./oauth-buttons";
export { BRAND_ICONS, BrandTile, IconTile, type BrandIcon, type BrandId, type IconTileProps } from "./brand-icons";
export {
  TableState,
  StatGrid,
  DashboardPage,
  SectionRow,
  type TableStateProps,
  type StatGridProps,
  type DashboardPageProps,
  type SectionRowProps,
} from "./data-states";

// In-page scroll-spy navigator (upstreamed from YunNEWS).
export { SectionNav, type SectionNavProps, type SectionNavItem } from "./section-nav";

// Archive calendar — month grid of days that have content (upstreamed from YunNEWS).
export { ArchiveCalendar, type ArchiveCalendarProps } from "./archive-calendar";

export { RankedList, type RankedListProps, type RankedListItem } from "./ranked-list";
export { QuotaRow, type QuotaRowProps, type QuotaLimit } from "./quota-row";
