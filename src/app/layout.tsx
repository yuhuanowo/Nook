import type { Metadata, Viewport } from "next";
import { Courier_Prime, Geist, JetBrains_Mono, LXGW_WenKai_Mono_TC, Noto_Sans_TC, Pixelify_Sans, Sono } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const notoTc = Noto_Sans_TC({
  variable: "--font-noto-tc",
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
});
// clock faces: pixel (default — it belongs to the pixel rooms), rounded mono, typewriter, a Chinese mono
const pixelify = Pixelify_Sans({ variable: "--font-pixel", subsets: ["latin"], weight: "variable", display: "swap" });
const sono = Sono({ variable: "--font-sono", subsets: ["latin"], axes: ["MONO"], display: "swap" });
const courier = Courier_Prime({ variable: "--font-courier", subsets: ["latin"], weight: ["400", "700"], display: "swap" });
const wenkai = LXGW_WenKai_Mono_TC({ variable: "--font-wenkai", subsets: ["latin"], weight: ["400", "700"], display: "swap", preload: false });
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
      className={`${geist.variable} ${notoTc.variable} ${pixelify.variable} ${sono.variable} ${courier.variable} ${wenkai.variable} ${jetbrains.variable} dark h-full antialiased`}
      data-theme="dark"
      data-scroll-behavior="smooth"
    >
      <body className="h-full">{children}</body>
    </html>
  );
}
