import type { AppProps } from "next/app";
import { Comfortaa } from "next/font/google";
import App from "@/App";
import Head from "next/head";
import { env } from "@/lib/env";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { ThemeProvider } from "@/components/theme-provider";
import { AppFluentThemeProvider } from "@/components/fluent-theme-provider";
import { AppTextScale } from "@/components/app-text-scale";
import "@/app/globals.css";
import "@/app/form-controls.css";

const comfortaa = Comfortaa({
  variable: "--font-comfortaa",
  subsets: ["latin"],
  weight: ["400", "700"],
});

const pageTitles: Record<string, string> = {
  "/login": "Sign in", "/register": "Complete registration",
  "/forgot-password": "Forgot password", "/reset-password": "Reset password",
  "/auth/reset-password": "Reset password", "/change-password": "Change password",
  "/verify-email": "Verify email", "/auth/sso/callback": "Company sign-in",
  "/onboarding": "Start onboarding", "/onboarding/dashboard": "Onboarding dashboard",
  "/onboarding/[step]": "Onboarding step", "/recruitment/offer": "Review offer",
};

export default function MyApp(props: AppProps) {
  return (
    <main className={`${comfortaa.variable} ${comfortaa.className}`}>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <title>{`${pageTitles[props.router.pathname] ?? "Page unavailable"} | ${env.NEXT_PUBLIC_APP_NAME}`}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="referrer" content="no-referrer" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#303194" />
      </Head>
      <ThemeProvider>
        <AppFluentThemeProvider>
          <AppTextScale />
          <SessionExpiryGuard />
          <App {...props} />
        </AppFluentThemeProvider>
      </ThemeProvider>
    </main>
  );
}
