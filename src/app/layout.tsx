import type { Metadata, Viewport } from "next";
import { Figtree, Inter, JetBrains_Mono, Noto_Sans_TC, Quicksand, Sora } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const notoTc = Noto_Sans_TC({
  variable: "--font-noto-tc",
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
});
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], display: "swap" });
const sora = Sora({ variable: "--font-sora", subsets: ["latin"], weight: ["400", "700"], display: "swap" });
const quicksand = Quicksand({ variable: "--font-quicksand", subsets: ["latin"], weight: ["700"], display: "swap" });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Nook 窩",
  description: "沉浸式線上自習室：雨聲、燈光、番茄鐘，一個安靜的窩讓你專心。",
  applicationName: "窩 Nook",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "Nook", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-Hant"
      className={`${inter.variable} ${notoTc.variable} ${figtree.variable} ${sora.variable} ${quicksand.variable} ${jetbrains.variable} dark h-full antialiased`}
      data-theme="dark"
      data-brand="amber"
      data-accent="amber"
      data-neutral="slate"
    >
      <body className="h-full">{children}</body>
    </html>
  );
}
