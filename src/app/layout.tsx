import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_TC, Outfit, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const notoTc = Noto_Sans_TC({
  variable: "--font-noto-tc",
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
});
const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], display: "swap" });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Nook 窩",
  description: "沉浸式線上自習室：雨聲、燈光、番茄鐘，一個安靜的窩讓你專心。",
};

export const viewport: Viewport = {
  themeColor: "#0b1020",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-Hant"
      className={`${inter.variable} ${notoTc.variable} ${outfit.variable} ${jetbrains.variable} dark h-full antialiased`}
    >
      <body className="h-full">{children}</body>
    </html>
  );
}
