import type { Metadata, Viewport } from "next";
import {
  IBM_Plex_Sans_Arabic,
  Noto_Sans_Arabic,
  Readex_Pro,
  Rubik,
  Vazirmatn,
} from "next/font/google";
import localFont from "next/font/local";
import { PageTransition } from "@/components/animate-ui/primitives/effects";
import { MotionProvider } from "@/components/MotionProvider";
import { DissolveProvider } from "@/components/dissolve/dust";
import { GlobalToastProvider } from "@/components/dissolve/global-toast-provider";
import "./globals.css"; // Global styles

const dana = localFont({
  src: [
    {
      path: "../public/Fonts/DanaFaNum-Regular.woff",
      weight: "100 400",
      style: "normal",
    },
    {
      path: "../public/Fonts/Dana-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../public/Fonts/DanaFaNum-Bold.woff",
      weight: "600 700",
      style: "normal",
    },
    {
      path: "../public/Fonts/Dana-ExtraBold.woff2",
      weight: "800 900",
      style: "normal",
    },
  ],
  variable: "--font-dana",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "size-adjust", value: "96%" },
    { prop: "ascent-override", value: "96%" },
    { prop: "descent-override", value: "36%" },
    { prop: "line-gap-override", value: "0%" },
  ],
});

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  variable: "--font-vazirmatn",
  display: "swap",
  preload: false,
});

const ibmPlexSansArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans-arabic",
  display: "swap",
  preload: false,
});

const notoSansArabic = Noto_Sans_Arabic({
  subsets: ["arabic", "latin"],
  variable: "--font-noto-sans-arabic",
  display: "swap",
  preload: false,
});

const rubik = Rubik({
  subsets: ["arabic", "latin"],
  variable: "--font-rubik",
  display: "swap",
  preload: false,
});

const readexPro = Readex_Pro({
  subsets: ["arabic", "latin"],
  variable: "--font-readex-pro",
  display: "swap",
  preload: false,
});

const FONT_VARIABLES = [
  dana.variable,
  vazirmatn.variable,
  ibmPlexSansArabic.variable,
  notoSansArabic.variable,
  rubik.variable,
  readexPro.variable,
].join(" ");

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark light",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#141415" },
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
  ],
};

const BASE_PATH = process.env.GITHUB_PAGES === "true" ? "/Home-Control-Dashboard" : "";

export const metadata: Metadata = {
  title: "سامانه هوشمند اینترنت اشیاء | Smart IoT Dashboard",
  description:
    "داشبورد مدرن و هوشمند کنترل و پایش دستگاه‌های اینترنت اشیاء مبتنی بر میکروکنترلر ESP32",
  applicationName: "Home Control Dashboard",
  keywords: ["ESP32", "IoT", "MQTT", "Smart Home", "اینترنت اشیاء", "خانه هوشمند"],
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "خانه هوشمند",
  },
  icons: {
    icon: [
      { url: `${BASE_PATH}/icons/pwa-192x192.png`, sizes: "192x192", type: "image/png" },
      { url: `${BASE_PATH}/icons/pwa-512x512.png`, sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: `${BASE_PATH}/icons/apple-touch-icon.png`, sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    type: "website",
    locale: "fa_IR",
    title: "سامانه هوشمند اینترنت اشیاء | Smart IoT Dashboard",
    description:
      "داشبورد مدرن و هوشمند کنترل و پایش دستگاه‌های اینترنت اشیاء مبتنی بر میکروکنترلر ESP32",
    siteName: "Home Control Dashboard",
  },
  twitter: {
    card: "summary",
    title: "سامانه هوشمند اینترنت اشیاء | Smart IoT Dashboard",
    description:
      "داشبورد مدرن و هوشمند کنترل و پایش دستگاه‌های اینترنت اشیاء مبتنی بر میکروکنترلر ESP32",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning className={`${FONT_VARIABLES} dark`}>
      <head>
        <link
          rel="preconnect"
          href="https://home-control-db.kamyarahangar157.workers.dev"
          crossOrigin="anonymous"
        />
        <link rel="preconnect" href="https://broker.emqx.io" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://broker.emqx.io" />
      </head>
      <body
        suppressHydrationWarning
        className="style-nova bg-background text-foreground min-h-dvh antialiased selection:bg-accent3-medium selection:text-text-primary font-sans"
      >
        <MotionProvider>
          <DissolveProvider>
            <GlobalToastProvider>
              <PageTransition effect="fade" name="route-page" className="min-h-dvh">
                {children}
              </PageTransition>
            </GlobalToastProvider>
          </DissolveProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
