import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import { PageTransition } from "@/components/animate-ui/primitives/effects/page-transition";
import { DissolveProvider } from "@/components/dissolve/dust";
import { HardwareActionConfirmModal } from "@/components/iot/HardwareActionConfirmModal";
import { GlobalToastProvider } from "@/components/dissolve/global-toast-provider";
import InstantPressFeedback from "@/components/InstantPressFeedback";
import { MotionProvider } from "@/components/MotionProvider";
import RuntimeDiagnosticsBootstrap from "@/components/RuntimeDiagnosticsBootstrap";
import CapacitorUpdaterBootstrap from "@/features/settings/public/CapacitorUpdaterBootstrap";
import DailyIconRuntime from "@/features/settings/public/DailyIconRuntime";
import { SITE_URL } from "@/lib/siteUrl";
import "./globals.css"; // Global styles

const dana = Vazirmatn({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dana",
  display: "swap",
});

const FONT_VARIABLES = dana.variable;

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

const APP_TITLE = "سامانه هوشمند اینترنت اشیاء | Smart IoT Dashboard";

const APP_DESCRIPTION =
  "داشبورد مدرن و هوشمند کنترل و پایش دستگاه‌های اینترنت اشیاء مبتنی بر میکروکنترلر ESP32";

const PWA_ICON_URL = `${BASE_PATH}/icons/pwa-512x512.png`;
const SHARE_IMAGE_URL = `${BASE_PATH}/icons/pwa-512x512.png`;

const STRUCTURED_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Home Control Dashboard",
  alternateName: "سامانه هوشمند اینترنت اشیاء",
  description: APP_DESCRIPTION,
  applicationCategory: "UtilitiesApplication",
  operatingSystem: "Any",
  inLanguage: "fa",
  url: SITE_URL,
  image: `${SITE_URL.replace(/\/$/, "")}/icons/pwa-512x512.png`,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: APP_TITLE,
  description: APP_DESCRIPTION,
  applicationName: "Home Control Dashboard",
  alternates: {
    canonical: "./",
  },
  keywords: ["ESP32", "IoT", "MQTT", "Smart Home", "اینترنت اشیاء", "خانه هوشمند"],
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "خانه هوشمند",
  },
  icons: {
    icon: [
      { url: `${BASE_PATH}/icons/pwa-192x192.png`, sizes: "192x192", type: "image/png" },
      { url: PWA_ICON_URL, sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: `${BASE_PATH}/icons/apple-touch-icon.png`, sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    type: "website",
    locale: "fa_IR",
    url: "./",
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    siteName: "Home Control Dashboard",
    images: [
      {
        url: SHARE_IMAGE_URL,
        width: 512,
        height: 512,
        alt: "Home Control Dashboard",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    images: [SHARE_IMAGE_URL],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning className={`${FONT_VARIABLES} dark`}>
      <head>
        <RuntimeDiagnosticsBootstrap />
        <script type="application/ld+json">{STRUCTURED_DATA}</script>
      </head>
      <body
        suppressHydrationWarning
        className="style-nova bg-background text-foreground min-h-dvh antialiased selection:bg-accent3-medium selection:text-text-primary font-sans"
      >
        <CapacitorUpdaterBootstrap />
        <DailyIconRuntime />
        <InstantPressFeedback />
        <MotionProvider>
          <DissolveProvider>
            <GlobalToastProvider>
              <HardwareActionConfirmModal />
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
