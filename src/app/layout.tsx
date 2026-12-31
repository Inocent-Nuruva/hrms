import type { Metadata, Viewport } from "next";
import { comfortaa, fredoka } from "@/lib/fonts";
import Script from "next/script";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { PwaProvider } from "@/components/pwa-provider";
import { AppFluentThemeProvider } from "@/components/fluent-theme-provider";
import { AppTextScale } from "@/components/app-text-scale";
import "./globals.css";
import "./form-controls.css";
import { cn } from "@/lib/utils";
import { APP_DESCRIPTION, APP_TITLE } from "@/lib/brand";
import { FluentDialogService } from "@/components/ui/fluent-dialog-service";


export const metadata: Metadata = {
  applicationName: APP_TITLE,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  title: {
    default: APP_TITLE,
    template: `%s | ${APP_TITLE}`,
  },
  description: APP_DESCRIPTION,
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_TITLE,
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-icon.png", type: "image/png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#303194",
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "antialiased",
        comfortaa.variable,
        fredoka.variable,
        comfortaa.className,
      )}
    >
      <body className="flex min-h-full flex-col">
        <Script src="/hrms-accent-bootstrap.js" strategy="beforeInteractive" />
        <ThemeProvider>
          <AppFluentThemeProvider>
            <PwaProvider />
            <AppTextScale />
            <SessionExpiryGuard />
            <TooltipProvider>
              {children}
              <FluentDialogService />
              <Toaster />
            </TooltipProvider>
          </AppFluentThemeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
