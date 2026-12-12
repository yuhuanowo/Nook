"use client";

import { YunUIProvider } from "@yuhuanowo/yunui/adapters";

/** YunUI's model and provider marks come from this site (public/yunui-icons, copied from vendor/yunui/icons), never a third-party CDN. */
const ADAPTERS = { iconBasePath: "/yunui-icons" };

export function Providers({ children }: { children: React.ReactNode }) {
  return <YunUIProvider adapters={ADAPTERS}>{children}</YunUIProvider>;
}
