import type { Metadata, Viewport } from "next";
import { Providers } from "./Providers";
import { Courier_Prime, Geist, JetBrains_Mono, Noto_Sans_TC, Pixelify_Sans, Sono } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const notoTc = Noto_Sans_TC({
  variable: "--font-noto-tc",
  // two weights: each adds ~100 KB of @font-face rules for the CJK subsets
  weight: ["400", "700"],
  display: "swap",
  preload: false,
});
// clock faces: pixel (default — it belongs to the pixel rooms), rounded mono, typewriter, a Chinese mono
const pixelify = Pixelify_Sans({ variable: "--font-pixel", subsets: ["latin"], weight: "variable", display: "swap" });
const sono = Sono({ variable: "--font-sono", subsets: ["latin"], axes: ["MONO"], display: "swap" });
const courier = Courier_Prime({ variable: "--font-courier", subsets: ["latin"], weight: ["400", "700"], display: "swap" });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

// the page's name and description stay as they are in both languages (a static shell under cacheComponents;
// reading the language cookie here would make every page dynamic). i18n: keep-block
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
      className={`${geist.variable} ${notoTc.variable} ${pixelify.variable} ${sono.variable} ${courier.variable} ${jetbrains.variable} dark h-full antialiased`}
      data-theme="dark"
      data-scroll-behavior="smooth"
    >
      <body className="h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
