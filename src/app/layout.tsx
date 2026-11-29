import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Overpass_Mono, Public_Sans } from "next/font/google";
import site from "@/lib/site.json";
import "./globals.css";

const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const display = Bodoni_Moda({ subsets: ["latin"], variable: "--font-bodoni", display: "swap" });
const mono = Overpass_Mono({ subsets: ["latin"], variable: "--font-overpass-mono", display: "swap" });

// Absolute URLs for the link-preview image: production, each Vercel preview, and locally.
const host =
  process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
const origin = host ? `https://${host}` : `http://localhost:${process.env.PORT ?? 3000}`;

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: `${site.name} · ${site.thesis}`,
  description: site.thesis,
  openGraph: { title: site.name, description: site.thesis, type: "website" },
  twitter: { card: "summary_large_image", title: site.name, description: site.thesis },
};

export const viewport: Viewport = { themeColor: site.themeColor };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${display.variable}`}>
      <body className="flex min-h-dvh flex-col antialiased [&>main]:w-full [&>main]:flex-1">{children}</body>
    </html>
  );
}
