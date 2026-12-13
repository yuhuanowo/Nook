import type { Lang } from "./lang";
import type { Messages } from "./messages";

// next-intl takes its key types from the zh-TW catalog: a wrong namespace or key is a type error
declare module "next-intl" {
  interface AppConfig {
    Locale: Lang;
    Messages: Messages;
  }
}
