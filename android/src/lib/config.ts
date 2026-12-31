/**
 * HRMS Employee App Configuration
 * Fluent 2 inspired neutral surfaces and semantic color for employee self-service.
 * Uses the same backend APIs as the web ESS (Employee Self Service).
 */

export const API_BASE_URL =
  // Change this to match your backend (same as web NEXT_PUBLIC_API_BASE_URL or default)
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || 'http://192.168.1.30:9999';

export function organizationWebUrl(id: number, page: 'central-hr' | 'manage' | 'portfolio') {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  try {
    const base = new URL(process.env.EXPO_PUBLIC_WEB_BASE_URL?.trim() || API_BASE_URL);
    if (base.protocol !== 'https:' || base.username || base.password) return null;
    return new URL(`/dashboard/organizations/${id}/${page}`, base.origin).href;
  } catch {
    return null;
  }
}

/** Product name. Keep in step with app.json and ios/HRMS/Info.plist. */
export const APP_BRAND = { primary: 'Umoja', secondary: 'HRMS' } as const;
export const APP_NAME = `${APP_BRAND.primary} ${APP_BRAND.secondary}`;
export const APP_SUBTITLE = 'Employee Portal';

// Storage keys (secure)
export const STORAGE_KEYS = {
  accessToken: 'hrms.accessToken',
  refreshToken: 'hrms.refreshToken',
  user: 'hrms.user',
  employee: 'hrms.employee',
} as const;

// Default query stale / cache times (ms)
export const QUERY_STALE_TIME = 1000 * 60 * 2; // 2 minutes
export const QUERY_CACHE_TIME = 1000 * 60 * 10; // 10 minutes

let selectedAppAccent = '#0078D4';

export function setAppAccentColor(color: string) {
  selectedAppAccent = color;
}

// Shared mobile palette aligned with the web self-service portal.
export const COLORS = {
  // Brand
  get primary() { return selectedAppAccent; },
  primaryDark: '#005A9E',
  onPrimary: '#ffffff',
  get accent() { return selectedAppAccent; },
  onAccent: '#ffffff',

  // Light
  background: '#F5F5F5',
  surface: '#ffffff',
  surfaceVariant: '#F0F0F0',
  onSurface: '#242424',
  onSurfaceVariant: '#616161',
  outline: '#D1D1D1',

  // Dark
  backgroundDark: '#1B1A19',
  surfaceDark: '#252423',
  surfaceVariantDark: '#323130',
  onSurfaceDark: '#F3F2F1',
  onSurfaceVariantDark: '#C8C6C4',
  outlineDark: '#605E5C',

  // Semantic
  success: '#059669',
  error: '#b91c1c',
  warning: '#b45309',
  get info() { return selectedAppAccent; },
} as const;

export type ColorKey = keyof typeof COLORS;
