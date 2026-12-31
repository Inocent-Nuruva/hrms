/**
 * The product name, in one place. To rebrand, change the two words here and in
 * the backend's src/config/app-brand.ts, then update the files that cannot
 * import this one: public/sw.js, public/service-unavailable.html,
 * desktop/brand.json, package.json (build.productName), android/app.json,
 * android/src/lib/config.ts and android/ios/HRMS/Info.plist.
 *
 * Icons, logos and splash screens are built from branding/source: see
 * branding/README.md.
 *
 * On screen, show it with <AppBrandName /> so the weights stay consistent.
 */
export const APP_BRAND = { primary: "Umoja", secondary: "HRMS" } as const

export const APP_NAME = `${APP_BRAND.primary} ${APP_BRAND.secondary}`

/** Marks non-production deployments in browser tabs, for example "UAT". */
const environmentLabel = process.env.NEXT_PUBLIC_ENV_LABEL?.trim()

/** Browser tabs, metadata and the installed app name. Plain text only. */
export const APP_TITLE = environmentLabel ? `${APP_NAME} ${environmentLabel}` : APP_NAME

export const APP_DESCRIPTION = `${APP_NAME} for attendance, leave, approvals, and reporting.`
