import path from "node:path";
import type { NextConfig } from "next";
import { resolveBackendOrigin } from "./src/lib/backend-origin";

export { resolveBackendOrigin };

const nextConfig: NextConfig = {
  output: "standalone",
  // Authentication and document-verification URLs can contain bearer values.
  logging: { incomingRequests: false },
  async headers() {
    return [
      { source: "/:path((?!privacy$|terms$|sitemap\\.xml$|robots\\.txt$|assets/hrms-sharing\\.png$).*)", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      ...["dashboard", "verify", "onboarding", "recruitment", "api", "auth", "me", "login", "register", "change-password", "reset-password", "forgot-password", "verify-email"].map(prefix => ({
        source: "/" + prefix + "/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }],
      })),
    ]
  },
  allowedDevOrigins: ["127.0.0.1", "192.168.1.165", "192.168.2.22"],
  bundlePagesRouterDependencies: true,
  // Dashboard routes are large. Keep only the active one resident so a long
  // dev session does not pin every visited page in memory.
  onDemandEntries: {
    maxInactiveAge: 20 * 1000,
    pagesBufferLength: 2,
  },
  experimental: {
    webpackMemoryOptimizations: true,
    // Fluent UI's barrel exports hundreds of modules. Only load the controls
    // referenced by each route so development compilation stays within the
    // memory budget.
    optimizePackageImports: [
      "@fluentui/react-components",
      "@fluentui/react-icons",
    ],
    // Avoid compiling every route into one large resident process. Routes are
    // compiled on first visit instead, keeping development memory bounded.
    preloadEntriesOnStart: false,
  },
  turbopack: {
    root: path.resolve(process.cwd()),
  },
  async redirects() {
    return [
      ...["/dashboard/official-duty/business-trips", "/dashboard/attendance/business-trips", "/dashboard/leave-management/business-trips"].map((source) => ({
        source,
        destination: "/dashboard/official-duty/activities?type=BUSINESS_TRIP",
        permanent: false,
      })),
      { source: "/dashboard/field/:view*", destination: "/dashboard/official-duty/field/:view*", permanent: false },
      { source: "/dashboard/me/field/:view*", destination: "/dashboard/official-duty/my-field/:view*", permanent: false },
      { source: "/dashboard/activities/:view(team|reviews)", destination: "/dashboard/official-duty/team-activities", permanent: false },
      { source: "/dashboard/me/activities/:view(today|reports)?", destination: "/dashboard/official-duty/daily-activities", permanent: false },
      { source: "/dashboard/attendance/work-from-home-requests", destination: "/dashboard/official-duty/work-from-home", permanent: false },
      { source: "/probation/cases/:id(\\d+)", destination: "/dashboard/probation/team?case=:id", permanent: false },
      { source: "/me/probation", destination: "/dashboard/me/probation", permanent: false },
      { source: "/me/finance/:view*", destination: "/dashboard/me/finance/:view*", permanent: false },
      { source: "/dashboard/me/payroll", destination: "/dashboard/me/finance", permanent: false },
      { source: "/dashboard/payroll/cutover", destination: "/dashboard/payroll/opening-balances/obligations", permanent: false },
    ];
  },
  async rewrites() {
    const backendOrigin = resolveBackendOrigin();
    return {
      // Backend owns uploads; stale frontend public files must not shadow them.
      // Only this app's /uploads paths match. External media URLs stay external.
      beforeFiles: [
        {
          source: "/uploads/:path*",
          destination: `${backendOrigin}/uploads/:path*`,
        },
      ],
      afterFiles: [
        {
          source: "/socket.io",
          destination: `${backendOrigin}/socket.io/`,
        },
        {
          source: "/socket.io/:path*",
          destination: `${backendOrigin}/socket.io/:path*`,
        },
      ],
      // Serve local API handlers, including dynamic profile media, before proxying.
      fallback: [
        {
          source: "/api/:path*",
          destination: `${backendOrigin}/api/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
